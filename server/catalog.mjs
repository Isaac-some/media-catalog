import { DatabaseSync } from 'node:sqlite';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fields = ['person','show','role','episodeTitle','file'];
const norm = text => String(text ?? '').normalize('NFKC').toLowerCase()
  .replace(/[\s·.,，：/《》\-、×+&；;|「」『』“”"'‘’【】():]/gu, '');
const uniq = values => [...new Set(values)];
const crew = n => [...(n.actors || []), ...(n.guests || [])];
const seasonText = s => s === 0 ? '特别篇' : '第' + s + '季';
const positive = value => Number.isInteger(value) && value > 0;
const workOf = key => key.split('_').slice(0,2).join('_');

function integer(params, key, fallback, min, max) {
  if (!params.has(key)) return fallback;
  const raw = params.get(key), n = Number(raw);
  if (!/^\d+$/.test(raw) || n < min || n > max) throw new ApiError(400, '请检查 ' + key + ' 参数。');
  return n;
}
function page(params, max) {
  return {limit:Math.min(max, integer(params,'limit',10,1,1e6)), offset:integer(params,'offset',0,0,1e7)};
}

// 一至三字的连续片段对应词条编号。先查片段，再用完整输入核实原词和别名。
function* grams(form) {
  const chars = Array.from(form);
  for (let i=0; i<chars.length; i++) for (let len=1; len<=3 && i+len<=chars.length; len++) {
    yield chars.slice(i, i+len).join('');
  }
}
function collectTerms(catalog, clips, levels, byNode) {
  const rows = new Map(), ids = new Map(), names = new Map();
  const add = (key,text,identity,work,aliases=[],extra={}) => {
    if (!text || !norm(text)) return;
    const token = key + '|' + identity;
    if (!rows.has(token)) rows.set(token,{key,text,identity:String(identity),refs:new Set(),alias:new Set(),...extra});
    const row = rows.get(token);
    row.refs.add(work);
    for (const alias of aliases) if (alias) row.alias.add(String(alias));
    return row;
  };
  // 保留不同编号的同名人物，原文姓名和同一编号下的旧名称仍可查找。
  for (const n of catalog.nodes) for (const a of crew(n)) {
    if (!a.name || a.id == null) continue;
    if (!ids.has(a.name)) ids.set(a.name,new Set());
    ids.get(a.name).add(String(a.id));
    names.set(String(a.id),a.name);
  }
  for (const n of catalog.nodes) {
    const key = workOf(n.key), w = byNode.get(key), imdb = levels[n.key]?.IMDb编号 || n.imdb;
    if (!w) throw new Error('作品缺失 ' + key);
    const aliases = [n.alt,...(n.aliases||[]),n.tmdb,imdb,levels[n.key]?.IMDb资料?.标题,n.key];
    if (w === n) {
      const mediaType = n.mediaType || (key.startsWith('movie_') ? 'movie' : 'tv');
      const detail = [mediaType==='movie' ? '电影' : '电视剧', n.date?.slice(0,4), n.alt!==n.name && n.alt]
        .filter(Boolean).join(' · ');
      aliases.push(n.tmdb && 'TMDB '+n.tmdb,imdb && 'IMDb '+imdb);
      add('show',n.name,n.key,key,aliases,{detail,mediaType});
    } else if (n.key.split('_').length === 4 && !/^第\s*\d+\s*集$/.test(n.name)) {
      const season = Number(n.key.split('_')[2]);
      add('episodeTitle',n.name,n.key,key,aliases,{nodeKey:n.key,detail:w.name+' · '+seasonText(season)+' 第'+n.num+'集'});
    }
    for (const a of crew(n)) {
      if (!a.name) continue;
      const id = String(a.id ?? a.name), base = names.get(id) || a.name;
      const person = ids.get(base)?.size > 1 && a.id != null ? base+'（编号 '+id+'）' : base;
      add('person',person,id,key,[base,a.name,a.en,id]);
      if (a.role?.trim() && norm(a.role)) {
        const role = add('role',a.role.trim(),key+'|'+norm(a.role),key,[],{show:w.name,showKey:key,people:new Set()});
        role.people.add(id);
        role.detail = w.name+' · '+(role.people.size > 1 ? role.people.size+' 位演员' : person);
      }
    }
  }
  for (const f of [...catalog.files,...clips]) {
    const key=workOf(f.key);
    if (!byNode.has(f.key)) throw new Error('文件缺少所属资料 ' + f.key);
    add('file',f.id,f.id,key,[],{detail:byNode.get(key).name+' · '+f.kind});
  }
  return rows;
}

function build(db, catalog, clips, totals, levels) {
  const byNode = new Map(catalog.nodes.map(n=>[n.key,n]));
  if (byNode.size !== catalog.nodes.length) throw new Error('资料编号重复');
  const terms = collectTerms(catalog,clips,levels,byNode);
  db.exec(`
    BEGIN;
    CREATE TABLE keywords(id INTEGER PRIMARY KEY,field TEXT,display TEXT,identity TEXT,attrs TEXT,
      UNIQUE(field,identity));
    CREATE TABLE postings(gram TEXT,term INTEGER,PRIMARY KEY(gram,term)) WITHOUT ROWID;
    CREATE TABLE forms(term INTEGER,form TEXT,PRIMARY KEY(term,form)) WITHOUT ROWID;
    CREATE TABLE refs(term INTEGER,work TEXT,PRIMARY KEY(term,work)) WITHOUT ROWID;
    CREATE INDEX refs_by_work ON refs(work,term);
    CREATE TABLE works(work TEXT PRIMARY KEY,title TEXT,totals TEXT,episode_total INTEGER);
    CREATE TABLE episodes(work TEXT,season INTEGER,episode INTEGER,node TEXT,
      PRIMARY KEY(work,season,episode)) WITHOUT ROWID;
    CREATE TABLE resources(id TEXT, node TEXT, kind TEXT, work TEXT, season INTEGER, episode INTEGER,
      quality TEXT, edition TEXT, format TEXT, payload TEXT, PRIMARY KEY(id,node,kind)) WITHOUT ROWID;
    CREATE INDEX by_version ON resources(work,kind,season,quality,edition,format,episode);
    CREATE INDEX by_episode ON resources(work,kind,season,episode,id);
    CREATE INDEX by_node ON resources(node,kind);
  `);
  const keyword=db.prepare('INSERT INTO keywords VALUES(?,?,?,?,?)');
  const posting=db.prepare('INSERT INTO postings VALUES(?,?)');
  const form=db.prepare('INSERT INTO forms VALUES(?,?)');
  const ref=db.prepare('INSERT INTO refs VALUES(?,?)');
  let id=0;
  for (const row of terms.values()) {
    const {key,text,identity,alias,refs,people,...details} = row;
    const forms=uniq([text,...alias].map(norm).filter(Boolean));
    keyword.run(++id,key,text,identity,JSON.stringify({...details,alias:[...alias],forms}));
    for (const w of refs) ref.run(id,w);
    const parts=new Set();
    for (const value of forms) {
      form.run(id,value);
      for (const part of grams(value)) parts.add(part);
    }
    for (const part of parts) posting.run(part,id);
  }
  const work=db.prepare('INSERT INTO works VALUES(?,?,?,?)');
  const episode=db.prepare('INSERT INTO episodes VALUES(?,?,?,?)');
  const file=db.prepare('INSERT INTO resources VALUES(?,?,?,?,?,?,?,?,?,?)');
  for (const n of catalog.nodes) {
    const parts=n.key.split('_');
    if (parts.length===2) work.run(n.key,n.name,JSON.stringify(totals[n.key]||{}),levels[n.key]?.TMDB资料?.总集数??null);
    if (parts.length===4) episode.run(workOf(n.key),+parts[2],+parts[3],n.key);
  }
  for (const f of [...catalog.files,...clips]) {
    const [,,sn,en]=f.key.split('_');
    const payload={...f};
    if (f.demo && !f.internal && !f.tos) {
      payload.tos=f.bvid ? 'tos://demo-video/'+f.key.replace('_','/')+'.mp4'
        : 'tos://demo-video-library/'+f.key+'/'+f.id+'.'+f.fmt;
    }
    file.run(f.id,f.key,f.kind,workOf(f.key),sn==null?null:+sn,en==null?null:+en,
      f.quality||'',f.edition||'',f.demo && !f.sampleSpec ? '' : String(f.fmt||'').toLowerCase(),JSON.stringify(payload));
  }
  db.exec('COMMIT; PRAGMA optimize;');
  return {
    nodes:catalog.nodes.length, works:db.prepare('SELECT COUNT(*) AS n FROM works').get().n,
    resources:db.prepare('SELECT COUNT(DISTINCT id) AS n FROM resources').get().n,
    usages:catalog.files.length+clips.length, keywords:id,
    features:db.prepare("SELECT COUNT(*) AS n FROM resources WHERE kind='正片'").get().n
  };
}

function suggest(db, params) {
  const {limit,offset}=page(params,20);
  const raw=(params.get('q')||'').trim(), field=params.get('field')||'';
  if (raw.length>128 || field && !fields.includes(field)) throw new ApiError(400,'请检查查询内容或字段。');
  const q=norm(raw);
  if (!q) return {items:[],limit,offset,hasMore:false};
  const scope=uniq((params.get('works')||'').split(',').map(k=>k.trim()).filter(Boolean));
  if (scope.length>200 || scope.some(k=>k.length>96)) throw new ApiError(400,'作品范围过大。');
  const chars=Array.from(q), lead=chars.slice(0,3).join(''), tail=chars.slice(-3).join('');
  const args={q,lead,tail,field,limit:limit+1,offset,scope:JSON.stringify(scope)};
  const rows=db.prepare(`
    WITH scoped AS (SELECT value AS work FROM json_each($scope))
    SELECT k.id,k.field AS key,k.display AS text,k.identity,k.attrs,
      (SELECT count(*) FROM refs r WHERE r.term=k.id AND r.work IN (SELECT work FROM scoped)) AS score,
      (SELECT count(*) FROM refs r WHERE r.term=k.id) AS refCount,
      max(CASE WHEN f.form=$q THEN 2 WHEN instr(f.form,$q)=1 THEN 1 ELSE 0 END) AS precision
    FROM postings p CROSS JOIN keywords k ON k.id=p.term JOIN forms f ON f.term=k.id
    WHERE p.gram=$lead AND ($field='' OR k.field=$field) AND instr(f.form,$q)>0
      AND ($lead=$tail OR EXISTS(SELECT 1 FROM postings p2 WHERE p2.gram=$tail AND p2.term=p.term))
    GROUP BY k.id
    ORDER BY (precision=2) DESC, (score>0) DESC, score DESC,precision DESC,refCount DESC,k.display,k.id
    LIMIT $limit OFFSET $offset
  `).all(args);
  const getRefs=db.prepare(`
    SELECT r.work, w.title FROM refs r JOIN works w ON w.work=r.work
    WHERE r.term=? ORDER BY (r.work IN (SELECT value FROM json_each(?))) DESC,w.rowid LIMIT 200
  `);
  const items=rows.slice(0,limit).map(({id,key,text,identity,attrs,score,refCount})=>{
    const works=getRefs.all(id,args.scope);
    const item={key,text,identity,...JSON.parse(attrs),scopeCount:score,refCount,refs:works.map(w=>w.work)};
    if(key==='person') item.detail=works.slice(0,2).map(w=>w.title).join('、');
    return item;
  });
  return {items,limit,offset,hasMore:rows.length>limit};
}

// 覆盖数来自同一份筛选结果的全部页。常规季和特别篇分开核对。
function features(db, params) {
  const {limit,offset}=page(params,100);
  const work=params.get('work'), season=integer(params,'season',null,0,1e5);
  if (!work) throw new ApiError(400,'请指定作品编号。');
  const title=db.prepare('SELECT * FROM works WHERE work=?').get(work);
  if (!title) throw new ApiError(404,'未找到该作品。');
  const scope=season==null?'season>0':'season=?', keys=season==null?[work]:[work,season];
  const episodes=db.prepare('SELECT season,episode,node AS nodeKey FROM episodes WHERE work=? AND '+scope+' ORDER BY season,episode').all(...keys);
  const dict=JSON.parse(title.totals);
  const expected=season==null?title.episode_total:dict[season]??null;
  const seasons=season==null?Object.keys(dict).map(Number).filter(n=>n>0):[season];
  const known=positive(expected) && expected===episodes.length && seasons.length===new Set(episodes.map(e=>e.season)).size &&
    seasons.every(n=>{
      const eps=episodes.filter(e=>e.season===n);
      return positive(dict[n]) && eps.length===dict[n] && eps.every((e,i)=>n===0||e.episode===i+1);
    });
  const args=[...keys], clauses=['work=?',"kind='正片'",scope];
  for(const attribute of ['quality','edition','format']) {
    const filter=uniq(params.getAll(attribute).flatMap(v=>v.split(',')).map(s=>s.trim()).filter(Boolean));
    if (!filter.length) continue;
    if (filter.length>40 || filter.some(s=>s.length>70)) throw new ApiError(400,'筛选条件过多或过长。');
    clauses.push(attribute+' COLLATE NOCASE IN ('+filter.map(()=>'?').join(',')+')');
    args.push(...filter);
  }
  const from=' FROM resources WHERE '+clauses.join(' AND ');
  const counts=db.prepare('SELECT node, count(*) AS n'+from+' GROUP BY node').all(...args);
  const present=new Set(counts.map(r=>r.node)),gaps=episodes.filter(e=>!present.has(e.nodeKey));
  const hits=episodes.length-gaps.length, complete=known&&gaps.length===0;
  const coverage={known,hits,total:episodes.length,need:expected,gaps,ok:complete};
  const hidden=['1','true'].includes(params.get('complete'))&&!complete;
  const total=hidden?0:counts.reduce((acc,c)=>acc+c.n,0);
  const items=hidden?[]:db.prepare('SELECT node AS nodeKey,season,episode,payload'+from+' ORDER BY season,episode,id LIMIT ? OFFSET ?')
    .all(...args,limit,offset).map(({payload,...where})=>({...JSON.parse(payload),work,...where}));
  return {items,total,limit,offset,hasMore:offset+items.length<total,work,season,coverage,matchedEpisodes:hits,expectedEpisodes:expected,complete};
}

// 只有本地数据变动才重新生成索引，整次构建成功后再替换，避免查询到混合版本。
export function createCatalog(root) {
  const files=['catalog','clips','totals','levels'].map(name=>join(root,name+'.json'));
  let current, signature;
  function refresh(){
    const next=files.map(path=>{
      const stat=statSync(path,{throwIfNoEntry:false});
      return stat?[stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs].join(':'):'-';
    }).join('|');
    if (next===signature) return;
    const data=files.map((path,i)=>{
      try { return JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,'')); }
      catch(e){if(i>=2&&e.code==='ENOENT')return {};throw e}
    });
    const db=new DatabaseSync(':memory:');
    try {
      const stats=build(db,...data);
      current?.db.close();
      current={db,stats,indexedAt:new Date().toISOString()};
      signature=next;
    } catch (e) {db.close();throw e}
  }
  refresh();
  return {
    query(path,params){
      try {refresh()} catch(e){console.error('数据更新失败',e.message);throw new ApiError(503,'资料正在更新，请稍后再试。')}
      const {db,stats,indexedAt}=current;
      switch(path) {
        case '/api/health':return {ok:true,engine:'sqlite',indexedAt,...stats};
        case '/api/suggest':return suggest(db,params);
        case '/api/features':return features(db,params);
        default:throw new ApiError(404,'未找到接口。');
      }
    },
    close(){current.db.close()}
  };
}
