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
const keys=new Set(catalog.nodes.map(n=>n.key));
assert.equal(keys.size,catalog.nodes.length);
assert(catalog.nodes.every(n=>!n.desc),'Public examples omit original plot descriptions');
assert(catalog.files.every(f=>!f.rows&&!f.bytes&&keys.has(f.key)&&media.images[f.id]));
const streamIds=new Set();
for(const clip of clips){
 const stream=clip.previewId||clip.id;
 assert(keys.has(clip.key)&&media.images[stream]&&/^V\d+$/.test(stream));
 streamIds.add(stream);
}
const allowed=new Set([...Object.values(media.images),...Object.values(media.large)].map(p=>p.replace(/^\.\//,'')));
for(const id of streamIds)allowed.add('assets/clips/'+id+'.mp4');
for(const path of allowed){
 assert(/^assets\/(images\/[ib]-[a-z0-9_-]+\.svg|images\/i-V\d+\.jpg|clips\/V\d+\.mp4)$/i.test(path),path);
 const file='web/'+path;
 assert(lstatSync(file).isFile());
 const bytes=readFileSync(file);
 assert(bytes.length>0,path);
 if(path.endsWith('.svg')) assert(!/<script|href\s*=|foreignObject|data:image/i.test(bytes.toString()),path);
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
