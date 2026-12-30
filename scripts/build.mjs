// Publish only the web client and the reviewed demonstration data.
import { readFileSync, writeFileSync, readdirSync, lstatSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Script } from 'node:vm';

process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const text=path=>readFileSync('web/'+path,'utf8');
const files=new Map();
const add=(name,bytes)=>{
 assert(!files.has(name),name+' duplicated');
 assert(!name.includes('..')&&!name.startsWith('/')&&!name.includes('\\'));
 files.set(name,bytes);
};
const fingerprint=bytes=>createHash('sha256').update(bytes).digest('hex').slice(0,12);
const datasets={};
for(const name of ['catalog','clips','media','levels','totals','icons']){
 const path='data/'+name+'.json',data=text(path);
 assert(!/file:\/\/|\/Users\/|\/private\/|https?:\/\/|tos:\/\/|飞书|原清单行|试入图片|样表图片/i.test(data),'Private source marker in '+path);
 datasets[name]=JSON.parse(data);
 add(path,JSON.stringify(datasets[name]));
}
const {catalog,media,clips}=datasets;
assert(!catalog.localCatalog && !catalog.internal && clips.every(x=>!x.previewSrc && !x.internal), 'Private catalogs must stay offline');
const keys=new Set(catalog.nodes.map(n=>n.key));
assert.equal(keys.size,catalog.nodes.length);
assert(catalog.nodes.every(n=>!n.desc),'Only the reviewed TMDB metadata may supply synopses');
const tmdbIds = new Map(catalog.nodes.map(n=>[n.key, String(n.tmdb)]));
for (const [key,level] of Object.entries(datasets.levels)) {
  const o=level.tmdbOverview;
  if (!o) continue;
  assert.deepEqual(Object.keys(o).sort(),['id','lang','text']);
  assert(Number.isSafeInteger(o.id) && tmdbIds.get(key)===String(o.id),'Wrong overview owner '+key);
  assert(['zh-CN','en-US'].includes(o.lang) && typeof o.text==='string' && o.text.length<=3000);
  assert(!/[:][/][/]|<script|eyJ[\w-]{20,}|[a-f0-9]{32,}/i.test(o.text),'Unexpected overview content '+key);
}
assert(catalog.files.every(f=>!f.rows&&!f.bytes&&keys.has(f.key)&&media.images[f.id]));
const stills=new Set(catalog.files.filter(f=>f.kind==='剧照').map(f=>f.key+'/'+f.id));
for(const n of catalog.nodes){
 if(n.still)assert(stills.has(n.key+'/'+n.still),'Unrelated still on '+n.key);
 for(const id of [n.still,n.poster,n.back].filter(Boolean))assert(media.images[id],'Missing artwork '+id);
}
// Platform references are validated separately from selectable inventory.
// The source's embed permission may be narrowed by the player at runtime.
const batch = catalog.nodes.filter(n => n.batch === 'crime');
const references = new Set(), collections = new Set();
const videoKinds = new Set(['Trailer','Teaser','Clip','Featurette','Behind the Scenes','Bloopers','Opening Credits']);
assert.equal(batch.length,100);
assert.equal(batch.filter(w => w.mediaType === 'tv').length,50);
for (const n of batch) {
  assert(/^(movie|tv)_\d+$/.test(n.key) && n.key === n.mediaType + '_' + n.tmdb);
  assert(n.name && n.alt && n.poster && n.onlineVideos.length);
  if (n.collection) {
    assert(n.mediaType === 'movie' && n.collection.id && n.collection.name);
    collections.add(n.collection.id);
    for (const id of [n.collection.poster, n.collection.back].filter(Boolean)) assert(media.images[id]);
  }
  for (const v of n.onlineVideos) {
    assert.deepEqual(Object.keys(v).sort(),['embed','key','name','site','type']);
    assert(typeof v.embed === 'boolean' && v.name && videoKinds.has(v.type));
    assert((v.site === 'YouTube' && /^[\w-]{11}$/.test(v.key)) || (v.site === 'Vimeo' && /^\d{1,15}$/.test(v.key)));
    const ref = v.site + ':' + v.key;
    assert(!references.has(ref), 'Duplicate video reference ' + ref);
    references.add(ref);
  }
}
assert.equal(references.size,352);
assert.equal(collections.size,17);
assert.equal(batch.flatMap(n => n.onlineVideos).filter(v => v.embed).length,351);
assert(catalog.files.every(f => !f.onlineVideos && !f.video_key && !f.embed && !f.tos));
const streamIds=new Set(), previewWorks=new Set(), previewSources=new Set();
for(const clip of clips){
 if(clip.kind==='预览片段'){
  assert.deepEqual(Object.keys(clip).sort(),['bvid','demo','fmt','id','key','kind','sampleSpec','source']);
  assert(batch.some(n=>n.key===clip.key) && clip.id==='P_'+clip.key);
  assert(clip.demo===true && clip.sampleSpec===true && clip.source==='哔哩哔哩' && clip.fmt==='mp4');
  assert(/^BV[a-zA-Z0-9]{10}$/.test(clip.bvid));
  assert(!previewWorks.has(clip.key) && !previewSources.has(clip.bvid));
  previewWorks.add(clip.key);
  previewSources.add(clip.bvid);
  continue;
 }
 assert(!clip.bvid);
 const stream=clip.previewId||clip.id;
 assert(keys.has(clip.key)&&media.images[stream]&&/^V\d+$/.test(stream));
 streamIds.add(stream);
}
assert.equal(previewWorks.size,batch.length);
assert.equal(streamIds.size,280);
const allowed=new Set([...Object.values(media.images),...Object.values(media.large)].map(p=>p.replace(/^\.\//,'')));
for(const id of streamIds)allowed.add('assets/clips/'+id+'.mp4');
// Only accept compact, content-addressed, single-frame WebP previews.
function checkPreview(bytes,path) {
 assert(bytes.length<110000 && path==='assets/images/'+createHash('sha256').update(bytes).digest('hex').slice(0,16)+'.webp',path);
 assert(bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP',path);
 assert.equal(bytes.readUInt32LE(4)+8,bytes.length,path);
 let frames=0,offset=12;
 while(offset<bytes.length){
  const type=bytes.toString('ascii',offset,offset+4),size=bytes.readUInt32LE(offset+4);
  assert(['VP8X','VP8 ','ALPH'].includes(type),'Unexpected metadata or animation in '+path);
  if(type==='VP8 '){
   frames++;
   const width=bytes.readUInt16LE(offset+14)&0x3fff,height=bytes.readUInt16LE(offset+16)&0x3fff;
   assert(width>0 && width<=960 && height>0 && height<=640,path);
  }
  offset+=8+size+(size%2);
 }
 assert(offset===bytes.length && frames===1,path);
}
for(const path of allowed){
 assert(/^assets\/(images\/[a-f0-9]{16}\.webp|clips\/V\d+\.mp4)$/.test(path),path);
 const file='web/'+path;
 assert(lstatSync(file).isFile());
 const bytes=readFileSync(file);
 assert(bytes.length>0,path);
 if(path.endsWith('.webp'))checkPreview(bytes,path);
 add(path,bytes)
}
for(const kind of ['images','clips'])for(const file of readdirSync('web/assets/'+kind)){
 assert(allowed.has('assets/'+kind+'/'+file),'Unreviewed asset '+file)
}
// Only the original, reviewed set of silent demonstrations may ship to Pages.
// Reject even a local recording renamed to a valid demo filename.
const demoHash=createHash('sha256');
for (const path of [...allowed].filter(p=>p.endsWith('.mp4')).sort()) {
  demoHash.update(path.split('/').at(-1)).update(files.get(path));
}
assert.equal(demoHash.digest('hex'),'04c08279f618ffaed05835ea722437616c47c119fa41275771a4f95b1319d511',
  'Public demonstration videos changed. Keep original media outside the public build.');
const bootstrap=text('js/bootstrap.js');
const list=/const modules\s*=\s*\[([^\]]+)\];/.exec(bootstrap);
const names=Array.from(list[1].matchAll(/['"]([a-z-]+)['"]/g),match=>match[1]);
assert(names.length&&new Set(names).size===names.length);
const bundle=names.map(n=>text('js/'+n+'.js')).join('\n;\n');
new Script(bundle);
const hash=fingerprint(bundle+bootstrap+text('css/app.css')+JSON.stringify(datasets));
const base='catalog-'+hash;
add('js/'+base+'.js',bundle);
add('js/boot-'+hash+'.js',bootstrap.replace(list[0],"const modules=['"+base+"'];").replace("name + '.json'","name + '.json?v="+hash+"'"));
add('css/'+base+'.css',text('css/app.css'));
// Fetch the application while loading the data. Evaluate it only after the data is ready.
add('index.html',text('index.html')
  .replace('js/bootstrap.js','js/boot-'+hash+'.js')
  .replace('css/app.css','css/'+base+'.css')
  .replace('</head>', '<link rel="preload" href="./js/'+base+'.js" as="script">\n</head>'));
add('version.json',JSON.stringify({id:hash,revision:process.env.GITHUB_SHA||'local',works:catalog.nodes.filter(n=>n.key.split('_').length===2).length,previews:streamIds.size,workPreviews:previewWorks.size,batchWorks:batch.length,onlineVideos:references.size}));
rmSync('dist',{recursive:true,force:true});
for(const [path,bytes]of files){
 const file='dist/'+path;
 mkdirSync(file.slice(0,file.lastIndexOf('/')),{recursive:true});
 writeFileSync(file,bytes)
}
console.log('Public web build',hash,'·',keys.size,'records ·',streamIds.size,'previews ·',files.size,'files');
