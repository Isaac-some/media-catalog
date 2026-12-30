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
assert(catalog.nodes.every(n=>!n.desc),'Public examples omit original plot descriptions');
assert(catalog.files.every(f=>!f.rows&&!f.bytes&&keys.has(f.key)&&media.images[f.id]));
const stills=new Set(catalog.files.filter(f=>f.kind==='剧照').map(f=>f.key+'/'+f.id));
for(const n of catalog.nodes){
 if(n.still)assert(stills.has(n.key+'/'+n.still),'Unrelated still on '+n.key);
 for(const id of [n.still,n.poster,n.back].filter(Boolean))assert(media.images[id],'Missing artwork '+id);
}
const streamIds=new Set();
for(const clip of clips){
 const stream=clip.previewId||clip.id;
 assert(keys.has(clip.key)&&media.images[stream]&&/^V\d+$/.test(stream));
 streamIds.add(stream);
}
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
add('index.html',text('index.html').replace('js/bootstrap.js','js/boot-'+hash+'.js').replace('css/app.css','css/'+base+'.css'));
add('version.json',JSON.stringify({id:hash,revision:process.env.GITHUB_SHA||'local',works:catalog.nodes.filter(n=>n.key.split('_').length===2).length,previews:streamIds.size}));
rmSync('dist',{recursive:true,force:true});
for(const [path,bytes]of files){
 const file='dist/'+path;
 mkdirSync(file.slice(0,file.lastIndexOf('/')),{recursive:true});
 writeFileSync(file,bytes)
}
console.log('Public web build',hash,'·',keys.size,'records ·',streamIds.size,'previews ·',files.size,'files');
