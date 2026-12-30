// Fail closed: a missing solver, parser error, unknown or skipped query is a failed run.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const smt = read('invariants.smt2');
function solve(input) {
  return execFileSync('z3', ['-in'], { input, encoding:'utf8', timeout:60000 }).trim();
}
const ids = (letter, n) => Array.from({length:n}, (_,i)=>letter+String(i+1).padStart(2,'0'));
const goals = new Set([...ids('P',30), ...ids('C',8)]);
const output = solve(smt);
assert.doesNotMatch(output, /unknown|error/i);
const chunks = output.split(/^(?=[PC]\d+\n)/m);
for (const chunk of chunks) {
  const [id, verdict, ...witness] = chunk.trim().split('\n');
  assert.ok(goals.delete(id), 'Unexpected or repeated query '+id);
  assert.equal(verdict, id.startsWith('P') ? 'unsat' : 'sat', id);
  if (verdict === 'sat') {
    assert.match(witness.join(''), /^\(\(.+\)\)$/);
    console.log(id, witness.join(' ').replace(/\s+/g,' '));
  } else assert.equal(witness.length,0,id);
}
assert.equal(goals.size,0,'Missing queries '+[...goals].join(', '));
console.log('✓ Z3 verified 30 model claims and returned 8 counterexamples');

// Check the encoding assumptions on every row of the public sample.
const {nodes, files} = JSON.parse(read('../web/data/catalog.json'));
const uses = files.concat(JSON.parse(read('../web/data/clips.json')));
const paths = new Set(), attributes = new Map(), keys = new Set(), position = new Map();
for (const {key,num} of nodes) {
  assert.match(key,/^(movie_[1-9]\d*|tv_[1-9]\d*(?:_(?:0|[1-9]\d*)(?:_[1-9]\d*)?)?)$/);
  assert.ok(!paths.has(key), key);
  const parts=key.split('_');
  if (parts.length>2) {
    const parent=key.slice(0,key.lastIndexOf('_'));
    assert.ok(paths.has(parent),'Missing or late parent of '+key);
    assert.equal(num,Number(parts.at(-1)),key);
    if (parts.length===4 && parts[2]!=='0') {
      assert.equal(num,(position.get(parent)??0)+1,'Non-sequential episode '+key);
      position.set(parent,num);
    }
  }
  paths.add(key);
}
for (const u of uses) {
  assert.ok(paths.has(u.key) && !paths.has(u.id) && !(u.id in Object.prototype) && u.kind,'Invalid usage '+u.id);
  assert.match(u.id,/^[\w.-]+$/);
  const key=JSON.stringify([u.id,u.key,u.kind]);
  assert.ok(!keys.has(key),'Duplicate usage '+key);
  keys.add(key);
  const attrs=['w','h','fmt','quality','edition','source','bytes','bvid','tos'].map(k=>u[k]);
  if (attributes.has(u.id)) assert.deepEqual(attrs,attributes.get(u.id),'Conflicting file '+u.id);
  attributes.set(u.id,attrs);
}
assert.equal(new Set([...attributes.keys()].map(x=>x.toLowerCase())).size,attributes.size,
  'File lookup must also be unambiguous after case folding');
console.log('✓ Sample assumptions',paths.size,'nodes,',keys.size,'usages,',attributes.size,'files');

if (process.argv.includes('--bridge')) {
  const { chromium } = await import('playwright');
  const { createApp } = await import('../server/index.mjs');
  const server = createApp({api:false});
  const browser = await chromium.launch({channel:'chrome'});
  try {
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const page=await browser.newPage();
    await page.goto('http://127.0.0.1:'+server.address().port+'/');
    await page.locator('.showCard').first().waitFor();
    const actual = await page.evaluate(() => {
      // Exercise the real predicates in this isolated tab. Never mutate the data files.
      const bits=(n,k)=>Array.from({length:k},(_,i)=>!!(n&(1<<i)));
      const [a,b]=Array.from(namesById,([id,name])=>({id,name})).slice(0,2);
      const names=[a.name,b.name];
      const actor=[],formats=[],choices=[],removals=[];
      for (const [kind,tag] of Object.entries({
        海报:'art',背景图:'art',标志:'art',预览片段:'preview',
        正片:'feature',剧照:'still',人物照:'portrait',预告片:'other'
      })) for (let lv=0;lv<3;lv++) for (let flags=0;flags<128;flags++) {
        const [cast,guest,onlyGuest,same,second,person,inventory]=bits(flags,7);
        const node={lv,show:works[0],actors:[...(cast?[a]:[]),...(second?[b]:[])],guests:guest?[a]:[]};
        const u={kind,node,personId:person?a.id:b.id};
        const s={...clean(),query:'shows='+works[0].key,actorNames:names,
          zGroup:onlyGuest?'guest':'',sameEpisode:same,inventory};
        actor.push([tag,lv,cast,guest,onlyGuest,same,(cast||guest)&&second,person,inventory,eligible(u,u,s)]);
      }
      for(let flags=0;flags<16;flags++) {
        const [demo,sampleSpec,requested,matches]=bits(flags,4);
        const x={demo,sampleSpec,node:works[0],kind:'正片',fmt:matches?'mp4':'mkv'};
        const s={...clean(),fmt:requested?'mp4':''};
        formats.push([demo,sampleSpec,requested,matches,eligible(x,x,s),verFileOK(x,s)]);
      }
      const ids=works.slice(0,3).map(w=>w.key);
      const set=n=>new Set(ids.filter((_,i)=>n&(1<<i)));
      const mask=s=>ids.reduce((n,k,i)=>s.has(k)?n|(1<<i):n,0);
      for(let a=0;a<8;a++) for(let b=0;b<8;b++) for(let c=0;c<8;c++) {
        if ((a&b)===a) {
          resultKeys=set(a); visibleKeys=set(b); st.batch=set(c);
          choices.push([a,b,c,mask(resultScope().keys)]);
        }
        st.batch=set(a); st.history=[{batch:set(b)}]; st.picked=set(a|b);
        selChange(set(c),false);
        removals.push([a,b,c,mask(st.picked)]);
      }
      return {actor,formats,choices,removals};
    });
    // Each instance asks whether the model and JS disagree on the exact same inputs.
    assert.deepEqual(Object.values(actual).map(xs => xs.length),[3072,16,216,512]);
    const cases=[];
    const compare=(bindings,expression,result)=>{
      const inputs=Object.entries(bindings).map(([k,v])=>'(= '+k+' '+v+')').join(' ');
      cases.push('(push) (assert (and '+inputs+' (distinct '+expression+' '+result+'))) (check-sat) (pop)');
    };
    for (const [k,lv,credit,guest,onlyGuest,same,allHere,person,inventory,value] of actual.actor) {
      const n=['(path 1 (- 1) (- 1))','(path 1 1 (- 1))','(path 1 1 1)'][lv];
      compare({k,n,credit,guest,onlyGuest,same,allHere,person,inventory},'actorView',value);
    }
    for (const [demoFile,hasSpec,formatRequested,formatMatches,search,coverage] of actual.formats) {
      assert.equal(search,coverage,'Coverage and search disagree on file format');
      compare({demoFile,hasSpec,formatRequested,formatMatches},'passed',search);
    }
    const set=n=>[0,1,2].reduce((s,i)=>n&(1<<i)?'(store '+s+' '+i+' true)':s,'empty');
    for(const [a,b,c,result] of actual.choices)
      compare({},'(choice '+set(a)+' '+set(b)+' '+set(c)+')',set(result));
    for(const [a,b,c,result] of actual.removals)
      compare({},'(unpick '+set(a)+' '+set(b)+' '+set(c)+')',set(result));
    const answers=solve(smt+'\n(echo "BRIDGE")\n'+cases.join('\n')).split('BRIDGE\n')[1].split('\n');
    assert.equal(answers.length,cases.length);
    answers.forEach((answer,i)=>assert.equal(answer,'unsat',cases[i]));
    console.log('✓ Chrome and Z3 agree on',cases.length,'instances');
  } finally {
    await browser.close();
    server.close();
  }
}
