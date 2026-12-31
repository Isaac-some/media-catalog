// These checks use the application scripts loaded by Chrome, not a test copy of
// the search engine. Expectations come from the original lists of owners/usages.
import { applyFilters, openFilters } from './test-search.mjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';

const seed = Number(process.env.PROPERTY_SEED ?? 20261230);
assert.ok(Number.isSafeInteger(seed), 'PROPERTY_SEED must be an integer');
const server = createApp();
const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const page = await browser.newPage();
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const req = route.request();
    if (!req.url().startsWith(base) || ['media', 'video'].includes(req.resourceType()) ||
        /\.mp4(?:$|\?)/.test(req.url())) {
      requests.push(req.url());
      return route.abort();
    }
    return route.continue();
  });
  console.log('Reproduce with PROPERTY_SEED=' + seed + ' node tests/properties.mjs');
  await page.goto(base + '?example=crime');
  await page.locator('.showCard').first().waitFor();
  const result = await page.evaluate(checkCatalog, seed);
  for (const [name, count] of Object.entries(result)) console.log('✓', name, count);
  await checkOffline(page,base);
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, [], 'Browsing, searching and exporting must not load media or contact platforms');
} finally {
  await browser.close();
  server.close();
}

async function checkCatalog(seed) {
  let state = seed >>> 0;
  function next(n) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return Math.floor(state * n / 4294967296);
  }
  const pick = a => a[next(a.length)];
  const sample = (a, n) => Array.from({length:n}, () => pick(a));
  const checks = {};
  function expect(ok, rule, input, extra) {
    if (!ok) throw Error(rule + ' · ' + JSON.stringify({seed, input, extra}));
    checks[rule] = (checks[rule] || 0) + 1;
  }
  // Order does not matter here, duplicates do.
  function same(actual, expected, rule, input) {
    const a = [...actual].sort(), b = [...expected].sort();
    const i = a.findIndex((v,j) => v !== b[j]);
    const index = i < 0 ? a.length : i;
    expect(i < 0 && a.length === b.length, rule, input,
      {index, got:a[index], want:b[index], counts:[a.length,b.length]});
  }
  function query(text) {
    const plan = actorQuery(text);
    expect(plan && !plan.error, 'parse', text, plan?.error);
    return asView(plan, text);
  }
  const useKey = u => JSON.stringify([u.id,u.key,u.kind]);
  const files = [...DATA.files,...CLIP_INFO];
  const keyOf = k => k.split('_').slice(0,2).join('_');
  const hitIds = s => scopeMatches(s.node, s).map(x => x.id);
  const cardKeys = () => {
    const keys=[];
    // Bound the walk so a broken next-page control fails instead of looping.
    for (let offset=0;offset<roots.length;offset+=24) {
      const cards=[...document.querySelectorAll('#main .showCard .goShow')];
      expect(cards.length>0 && cards.length<=24,'shelf page size',[offset,cards.length]);
      expect(!document.querySelector('#side').childElementCount,'no shelf tree',offset);
      keys.push(...cards.map(el=>el.dataset.act.slice(3)));
      const next=document.querySelector('#main [data-act="worksNext"]:enabled');
      if (!next) break;
      next.click();
    }
    return keys;
  };

  // Neither shared artwork nor the old entry link may change the scope of a shelf.
  const roots = DATA.nodes.filter(n => n.key.split('_').length === 2);
  const rootKeys = roots.map(w => w.key);
  same(cardKeys(), rootKeys, 'full shelf on legacy link');
  for (const medium of ['movie','tv','all','movie','all']) {
    openShelf(medium);
    same(cardKeys(), rootKeys.filter(k => medium === 'all' || k.startsWith(medium+'_')), 'shelf partition', medium);
  }
  for (const w of roots) {
    const selected = asView(vfPlan([showTerm(w)]), w.name);
    expect(selected.node?.key === w.key, 'identity survives same-name selection', w.key);
    for (const word of new Set([w.name,w.alt,w.key,...(w.aliases || [])].filter(Boolean))) {
      const terms = keywordIndex.match(qnorm(word)).filter(t=>t.key==='show' && t.identity===w.key);
      expect(terms.length===1 && terms[0].refs.has(w.key), 'title index', [word,w.key]);
    }
    for (const title of new Set([w.name,w.alt].filter(Boolean))) {
      const s = query(title+' 海报');
      expect(s.type === '海报' && (s.node === w || matchesWork(w,s)), 'title + type', [title,w.key]);
    }
    if (w.date) {
      const y = w.date.slice(0,4);
      for (const ending of ['', '年']) {
        const s = query(w.name+' '+y+ending);
        expect(s.year===y && valid(w,s.node,'全部',s), 'year vs ID or sequel', [w.key,y,ending]);
      }
    }
    const sources = onlineItems(w);
    same(sources.map(v => v.key), (w.onlineVideos || []).map(v => v.key), 'provider references retained',w.key);
    for (const v of sources) {
      const [url] = onlineUrls(v);
      expect(url.includes(v.key) && !records[v.key] && (v.embed || !mayEmbed(v)), 'external links stay references',v.key);
    }
    const previews = w.direct.filter(x=>x.kind==='预览片段');
    same(previews.map(x=>x.id), w.batch==='crime' ? ['P_'+w.key] : [], 'one preview per imported work',w.key);
    for (const x of previews) {
      expect(workVideoId(x) && x.key===w.key && !vvSource(x) &&
        expAddress(x)==='tos://demo-video/'+w.key.replace('_','/')+'.mp4', 'stream and export separated',w.key);
    }
  }
  for (const e of DATA.nodes.filter(n=>n.lv===2)) {
    const own = e.direct.filter(x=>x.kind==='剧照').map(x=>x.id);
    const tile = artTile(e);
    expect(!e.cover || own.includes(e.cover), 'episode still belongs to episode',e.key,e.cover);
    const seasonArt=e.parent.direct.some(f=>['海报','背景图'].includes(f.kind) && IMAGES[f.id]);
    const credit=seasonArt?'本季封面':e.show.cover?'整剧封面':'暂无封面';
    expect(!tile.includes(' src=') && (e.cover || tile.includes(credit)),
      'lazy thumbnail and marked fallback',e.key);
  }
  expect(!document.querySelector('video,iframe,input[webkitdirectory]'), 'no directory or player on browse');

  // Rebuild filmography and episode membership from cast lists, without using
  // the production actor filter. A guest credit never implies other episodes.
  const people = fullCast.filter(a=>/^[\u4e00-\u9fff]{3,4}$/.test(a.name) && !showNames.has(qnorm(a.name)));
  const selectedPeople = new Set(['张颂文','张译','高叶', ...sample(people,18).map(p=>p.name)]);
  for (const name of selectedPeople) {
    const mentioned = n => [...n.actors,...n.guests].some(a=>namesById.get(String(a.id))===name || a.name===name);
    const owners = new Set(DATA.nodes.filter(mentioned).map(n=>keyOf(n.key)));
    const base = query(name);
    const ids = new Set(hitIds(base));
    const kinds = ['海报','背景图','标志','预览片段','正片','剧照'];
    for (const kind of kinds) {
      const expected = new Set(files.filter(u => u.kind===kind &&
        (u.node.lv===2 ? mentioned(u.node) : owners.has(keyOf(u.key)) && kind!=='正片' && kind!=='剧照')).map(u=>u.id));
      const viaTab = scopeMatches(base.node,base).filter(x=>valid(x,base.node,kind,base)).map(x=>x.id);
      same(viaTab,expected,'cast vs original lists',[name,kind]);
      for (const queryText of [name+kind,name+' + '+kind,kind+' '+name]) {
        same(hitIds(query(queryText)),expected,'cast + category equivalent',queryText);
      }
      const terms = [{key:'person',text:name},{key:'type',text:kind}];
      const view = asView(vfPlan(terms),'');
      same(hitIds(view),expected,'token selection equivalent',[name,kind]);
      const badges = getKinds(scopeMatches(view.node,view),view);
      expect(Object.entries(badges).every(([k,n]) => n === (k===kind || k==='全部' ? expected.size : 0)),
        'explicit resource type limits every category count',[name,kind,badges]);
      expect([...expected].every(id=>ids.has(id)),'adding a category only narrows',[name,kind]);
    }
  }

  for (const name of ['高叶','张译','李健']) {
    const s = query('张颂文 '+name+' 同集 剧照');
    const credited = (n, actor) => [...n.actors,...n.guests].some(a=>a.name===actor);
    const expected = files.filter(f=>f.kind==='剧照' && ['张颂文',name].every(a=>credited(f.node,a)));
    same(hitIds(s),new Set(expected.map(f=>f.id)),'co-credit on same episode',name);
  }
  for (const op of ['<','≤','=','≥','>']) {
    const a = pick(DATA.files.filter(f=>f.w && f.h));
    const pass = x => ({'<':x<0,'≤':x<=0,'=':x===0,'≥':x>=0,'>':x>0})[op];
    const expected = new Set(DATA.files.filter(f=>f.w && f.h && pass(f.w-a.w) && pass(f.h-a.h) &&
      f.kind===a.kind && f.fmt===a.fmt).map(f=>f.id));
    const text = a.kind+' 宽度'+op+a.w+' 高度'+op+a.h+' '+a.fmt;
    same(hitIds(query(text)),expected,'width, height and format must agree',text);
  }

  // One file must satisfy all tests. Unknown demo specifications and missing
  // versions must not be substituted. Compare the browser with SQLite too.
  const actualSpecs=files.filter(f=>f.kind==='正片');
  const featureShows=[...new Set(actualSpecs.map(u=>keyOf(u.key)))].map(k=>nodes[k]);
  for (const w of featureShows) for (const root of [w,...w.children]) {
    const episodes = (root.lv ? [root] : w.children.filter(n=>n.num>0)).flatMap(n=>n.children);
    const keys = new Set(episodes.map(n=>n.key));
    const available = actualSpecs.filter(f=>keys.has(f.key));
    for (const [fmt, quality, edition] of [
      ['','',''],['mp4','',''],['mkv','',''],['mp4','4K',''],['','1080p',''],['','4K','杜比视界'],
    ]) {
      const s = {...clean(),node:root,type:'正片',fmt,qualities:quality?[quality]:[],editions:edition?[edition]:[]};
      const expectFiles = available.filter(f => (!(fmt || quality || edition) || !f.demo || f.sampleSpec) &&
        (!fmt || fmt===f.fmt) && (!edition || edition===f.edition) && (!quality || quality===f.quality));
      const gaps = episodes.filter(n=>!expectFiles.some(f=>f.key===n.key)).map(n=>n.key);
      const input = [root.key,fmt,quality,edition];
      const cov = verCoverage(root,s);
      same(cov.gaps.map(n=>n.key),gaps,'coverage gaps',input);
      same(hitIds(s).filter(id=>keys.has(records[id].key)),expectFiles.map(f=>f.id),'single-file conditions',input);
      const p = new URLSearchParams({work:w.key,format:fmt,quality,edition,limit:100});
      if (root.lv) p.set('season',root.num);
      const response = await fetch('/api/features?'+p);
      const api = await response.json();
      expect(response.ok && api.complete===cov.ok && api.coverage.known===cov.known &&
        api.total===expectFiles.length && api.coverage.hits===episodes.length-gaps.length,'API vs browser coverage',input);
      same(api.coverage.gaps.map(v=>v.nodeKey),gaps,'API missing episodes',input);
    }
  }
  for (const f of files.filter(u=>u.demo&&!u.sampleSpec)) {
    for (const [field,value] of [['width',1],['height',1],['fmt',f.fmt],['formats',[f.fmt]]]) {
      const s = {...clean(),node:f.node,[field]:value};
      expect(!valid(records[f.id], f.node,'全部',s),'unspecified demo does not satisfy file filters',[f.id,field]);
      if (f.kind==='正片') expect(!verFileOK(f,s),'unspecified demo does not satisfy coverage',[f.id,field]);
    }
  }

  // Selection keys include owner and usage. Enumerating the original source rows
  // independently checks shared files even if the UI happens to show only one.
  const owner = new Map(files.map(u=>[useKey(u),u]));
  const branch = n => {
    const below = k => k===n.key || k.startsWith(n.key+'_');
    return [...DATA.nodes.filter(x=>below(x.key)).map(x=>x.key),
      ...files.filter(u=>below(u.key)).map(useKey)];
  };
  const byType = (keys,t) => keys.filter(k=>t==='全部'||(owner.get(k)||nodes[k]).kind===t);
  const shared = all.filter(x=>!x.isNode && x.uses.length>1);
  for (const x of shared) {
    for (const u of x.uses) {
      const s = {...clean(),node:u.node,tab:u.kind,direct:true};
      same(activeUses(x,s).map(useKey),[useKey(u)],'shared file restricted by owner and role',useKey(u));
    }
  }
  const clear = () => {
    for (const batch of selectionBatches()) batch.clear();
    st.picked.clear();
    st.history.length=0;
  };
  for (const n of [...featureShows,...sample(DATA.nodes,32)]) {
    clear();
    const keys = branch(n);
    same(selBranch(n),keys,'hierarchy closure',n.key);
    const types = ['全部','海报','剧照','正片','预览片段','季','集','人物照','剧','电影'];
    const wanted = pick(types);
    Object.assign(st,clean(),{node:n,tab:wanted,mode:pick(['A','B','C']),limit:1+next(5)});
    buildCounts();
    const matching=byType(keys,wanted);
    const input=[n.key,wanted,st.mode];
    same(resultScope().keys,matching,'empty selection exports only hits',input);
    same(selHere(),matching,'select all covers unseen pages',input);
    same(shownHits.map(x=>x.id),new Set(matching.map(k=>owner.get(k)?.id||k)),'unique visible results',input);
    const picks = new Set(sample(keys,1+next(25)));
    selChange(picks,true);
    selChange(picks,true);
    same(st.picked,picks,'selection idempotent',input);
    for (const t of [wanted,'全部',pick(types)]) {
      st.tab=t;
      buildCounts();
      const matches=byType(keys,t), filtered=matches.filter(k=>picks.has(k));
      const expected=filtered.length ? filtered : matches;
      same(resultScope().keys,expected,'scope follows visible selection', [n.key,t]);
      const total = new Set(expected.map(k=>owner.get(k)?.id||k)).size;
      expect(resultScope().total===total,'count files once across uses',[n.key,t,total]);
    }
    selChange(picks,false);
    expect(!st.picked.size,'cancel restores initial state',input);
  }

  // Confirming expansion in a draft must not write back to the next export.
  for (const w of sample(roots.filter(w=>w.files.length),6)) {
    clear();
    const keys = branch(w);
    const initial = new Set(sample(keys,Math.max(1,Math.floor(keys.length/4))));
    selChange(initial,true);
    startExport(initial,'本次已选',false);
    selectionAction('selExpand',w.key);
    same(exportDraft.keys,initial,'expansion is pending',w.key);
    selectionAction('selConfirm',w.key);
    same(exportDraft.keys,keys,'explicit expansion covers branch',w.key);
    selectionAction('selRestore',w.key);
    same(exportDraft.keys,initial,'restore exact selection',w.key);
    same(st.picked,initial,'draft cannot mutate picks',w.key);
    closePanel();
  }

  // A file can be selected in several searches. Back navigation and bounded
  // history are not instructions to remove that file from the cumulative tray.
  for (const f of sample(files,3)) {
    const k=useKey(f);
    for (const transitions of [0,51+next(8)]) {
      clear();
      search('', 'node:'+f.key);
      search('', 'file:'+f.id);
      selChange([k],true);
      if (!transitions) {
        document.querySelector('#main [data-act=prev]').click();
      } else {
        for (let i=0;i<transitions;i++) search('', 'file:'+pick(files).id);
        search('', 'file:'+f.id);
      }
      expect(!st.batch.has(k) && st.picked.has(k) && visibleKeys.has(k),'old selection isolated',[k,transitions]);
      selChange([k],true);
      selChange([k],false);
      expect(!st.batch.has(k) && st.picked.has(k),'old pick survives new cancellation',[k,transitions]);
    }
  }

  // Pick each uniform edition, including an incomplete version. No lower quality
  // may fill the missing episodes and unrelated files must stay selected.
  for (const w of featureShows) {
    clear();
    search('', 'node:'+w.key);
    const other = w.files.find(x=>x.kind!=='正片');
    const keep = other.uses.filter(u=>u.node.show===w).map(useKey);
    selChange(keep,true);
    const versions = actualSpecs.filter(f=>keyOf(f.key)===w.key);
    for (const spec of [...new Set(versions.map(vbSpec).filter(Boolean)), 'all']) {
      vbOpen(w);
      const radio = [...modal.querySelectorAll('[name=vbVersion]')].find(r=>r.value===spec);
      expect(!!radio,'offered version', [w.key,spec]);
      radio.click();
      vbDismiss(true);
      const expected=versions.filter(f=>spec==='all'||vbSpec(f)===spec).map(useKey);
      same(st.batch,[...keep,...expected],'uniform version and no fallback',[w.key,spec]);
    }
  }

  // Export content is checked against the independently selected raw rows, even
  // when the parent record was not explicitly selected and a file has two owners.
  clear();
  const fullKeys=[...DATA.nodes.map(n=>n.key), ...owner.keys()];
  const groups=[[works.find(w=>w.mediaType==='movie').key,works.find(w=>w.mediaType!=='movie').key],...shared.map(x=>x.uses.map(useKey)),...Array.from({length:24},()=>sample(fullKeys,1+next(32)))];
  for (const keys of groups) {
    const chosen = new Set(keys), d=selectedData(chosen);
    const rows = [...chosen].filter(k=>owner.has(k)).map(k=>owner.get(k));
    const docs = [...chosen].filter(k=>!owner.has(k));
    const parents = new Set();
    for (let k of [...docs,...rows.map(u=>u.key)]) {
      while (k.includes('_')) {
        parents.add(k);
        k=k.slice(0,k.lastIndexOf('_'));
      }
    }
    const fields = fldOptions(d).flatMap(([,f])=>f);
    fldSaved=new Set(['原件编号','所属资料号','用途',...(keys===groups[0]?['首播日期']:[]),...sample(fields,1+next(fields.length))]);
    const csv=fieldDownload(d,true), json=fieldDownload(d,false);
    const [header,...lines]=csv.slice(1).split('\r\n');
    const movie=[...d.nodes.values()].some(n=>n.mediaType==='movie');
    const names=movie?{剧名:'作品名',剧演员表:'作品演员表'}:{};
    const labels=fields.filter(k=>fldSaved.has(k)).map(k=>names[k] || k);
    same(header.split(','),labels.map(k=>'"'+k+'"'),'CSV chosen fields only',keys);
    expect(lines.length===chosen.size,'one CSV row per document or use',keys);
    expect(!/https?:\/\/|blob:|file:\/\/|BV\w{10}/i.test(csv+json),'no source URL or player ID',keys);
    const data=JSON.parse(json);
    same(data.直接选取的资料编号,docs,'explicit records only',keys);
    same(Object.keys(data.资源资料),parents,'reference closure',keys);
    same(Object.keys(data.原件信息),new Set(rows.map(u=>u.id)),'unique files',keys);
    same(data.用途明细.map(r=>JSON.stringify([r.原件编号,r.所属资料号,r.用途])),rows.map(useKey),'all selected uses',keys);
    for (const u of rows) {
      const expected=fldSaved.has('TOS 地址') && u.demo ? u.tos : undefined;
      expect(data.原件信息[u.id]['TOS 地址']===expected,'address opt-in',u.id);
    }
  }
  return checks;
}

// Synthetic, offline-only package. Identical labels with distinct IDs must stay
// separate. A preview path or signed link must never silently become an export.
async function checkOffline(page,base) {
  const sources = ['tos://demo-test/file.mp4','tos://demo-test/file.mp4?token=abc',
    'https://example.invalid/a.mp4','./assets/clips/mock.mp4','file:///example.mp4',''];
  const data = {
    catalog:{localCatalog:true,files:[],nodes:[
      {key:'tv_1',sourceId:'001',name:'同名',actors:[{name:'同名演员',id:11}]},
      {key:'movie_1',sourceId:'002',name:'同名',mediaType:'movie',actors:[{name:'同名演员',id:22}]},
      {key:'tv_1_1',sourceId:'003',num:1},
      {key:'tv_1_1_1',sourceId:'004',num:1,name:'第一集',guests:[{name:'同名演员',id:33}]},
    ]},
    clips:sources.map((tos,i)=>({id:'test'+i,key:'tv_1_1_1',kind:'正片',fmt:'mp4',tos,
      demo:true,internal:true,previewSrc:'./assets/clips/mock.mp4'})),
    levels:{}, totals:{}, media:{images:{},large:{}},
  };
  await page.route(/\/data\/(catalog|clips|levels|totals|media)\.json/,r=>{
    const key = new URL(r.request().url()).pathname.split('/').pop().split('.')[0];
    return r.fulfill({json:data[key]});
  });
  await page.goto(base);
  await page.locator('.showCard').first().waitFor();
  assert.ok(await page.locator('#side').isHidden());
  assert.equal(await page.locator('#side').textContent(),'');
  const checked = await page.evaluate(()=>{
    const identities = fullCast.map(person=>{
      const state=asView(vfPlan([{key:'person',text:person.name,identity:String(person.id)}]),'');
      return [person.id,scopeMatches(null,state).filter(x=>x.isNode).map(x=>x.key)];
    });
    const d=selectedData(new Set(CLIP_INFO.map(expUseId)));
    fldSaved=new Set(['原件编号','所属资料号','TOS 地址']);
    return {identities,csv:fieldDownload(d,true),json:fieldDownload(d,false),known:verCoverage(nodes.tv_1).known};
  });
  assert.deepEqual(Object.fromEntries(checked.identities), {11:['tv_1'],22:['movie_1'],33:['tv_1_1_1']});
  assert.equal(checked.known,false);
  const payload=JSON.parse(checked.json);
  assert.equal(payload.用途明细.length,sources.length);
  for (const r of payload.用途明细) assert.deepEqual(r.归属路径,['001','003','004']);
  for (const output of [checked.csv,checked.json]) {
    assert.equal(output.split(sources[0]).length,2);
    for (const value of sources.slice(1,-1)) assert.ok(!output.includes(value),value);
  }
  console.log('✓ offline identity, unverified episode count and address isolation');

  // Test the rendering boundary, not network throughput or production-scale ingestion.
  const size=10000;
  data.catalog.nodes=Array.from({length:size},(_,i)=>({
    key:'movie_'+(i+1),name:'样本电影'+i,mediaType:'movie',date:(2020+i%4)+'-01-01',
  }));
  data.clips=[];
  await page.goto(base);
  const cards=page.locator('#main .showCard');
  await cards.first().waitFor();
  assert.equal(await cards.count(),24);
  assert.ok(await page.locator('#side').isHidden());
  assert.equal(await page.locator('#side *').count(),0);
  assert.equal(await page.evaluate(()=>resultScope().total),size);
  await openFilters(page);
  if (!await page.locator('#fxMore').evaluate(el=>el.open))
    await page.locator('#fxMore summary').click();
  const bounds = page.locator('[data-fx-range="year"]');
  assert.equal(await bounds.count(),2);
  for (const input of await bounds.all()) await input.fill('2020');
  await applyFilters(page);
  const rows=page.locator('#side .treeRow[data-act^="go:movie_"]');
  assert.equal(await rows.count(),24);
  assert.equal(await cards.count(),24);
  await page.locator('#main [data-act="selHere"]').click();
  const selected=await page.evaluate(()=>[...st.batch].sort());
  assert.deepEqual(selected,data.catalog.nodes.filter(n=>n.date.startsWith('2020')).map(n=>n.key).sort());
  console.log('✓ 10,000 synthetic titles, 24 per page, all 2,500 matching titles selected');
}
