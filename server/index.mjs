// Node 24+ · 仅依赖内置模块。程序所在目录决定静态站点位置。
import { createServer } from 'node:http';
import { createReadStream, realpathSync, readFileSync, lstatSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { createCatalog, ApiError } from './catalog.mjs';

const webDir=fileURLToPath(new URL('../web/',import.meta.url));
const types={
  '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8','.jpg':'image/jpeg','.jpeg':'image/jpeg',
  '.avif':'image/avif','.png':'image/png','.webp':'image/webp','.gif':'image/gif',
  '.ico':'image/x-icon','.svg':'image/svg+xml','.woff2':'font/woff2',
  '.mp4':'video/mp4','.webm':'video/webm','.m4v':'video/mp4','.wasm':'application/wasm'
};

function send(res,code,data){
  const json=JSON.stringify(data);
  res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Content-Length':Buffer.byteLength(json)});
  res.end(json);
}
function parseRange(value,size){
  const m=/^bytes=(\d*)-(\d*)$/i.exec(value.trim());
  if(!m||(!m[1]&&!m[2])||!size)return null;
  const start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));
  const end=m[1]&&m[2]?Math.min(size-1,Number(m[2])):size-1;
  return start<=end?{start,end}:null;
}
function decodePath(target) {
  let path;
  try {path=decodeURIComponent(target.split('?')[0])}catch{throw new ApiError(400,'路径编码错误。')}
  if (!path.startsWith('/') || path.startsWith('//') || /[\x00-\x1f\\]/.test(path)
      || path.split('/').some(part=>part.startsWith('.'))) throw new ApiError(403,'禁止访问该路径。');
  return path;
}
async function serveFile(req,res,root,path,privateFile=false){
  const requested=join(root,path,path.endsWith('/')?'index.html':'');
  const filename=await realpath(requested);
  if(!filename.startsWith(root+sep) || (privateFile && filename!==requested))throw new ApiError(403,'禁止访问该路径。');
  const info=await stat(filename);
  if(!info.isFile())throw new ApiError(404,'文件不存在。');
  // A catalog refresh must see added or removed local previews even if the JSON is unchanged.
  const capabilities=[res.getHeader('X-Catalog-Previews'),res.getHeader('X-Catalog-Extra-Previews')].filter(Boolean).join('-');
  const etag='"'+info.size.toString(16)+'-'+info.mtimeMs.toString(16)+(capabilities?'-'+capabilities:'')+'"';
  const headers={
    'Content-Type':types[extname(filename).toLowerCase()] || 'application/octet-stream',
    'Accept-Ranges':'bytes','ETag':etag,'Cache-Control':privateFile?'no-store':'no-cache',
    'Last-Modified':info.mtime.toUTCString()
  };
  if(req.headers['if-none-match']===etag){res.writeHead(304,headers);res.end();return}
  let range;
  if(req.headers.range && (!req.headers['if-range'] || req.headers['if-range']===etag)){
    range=parseRange(req.headers.range,info.size);
    if(!range){res.writeHead(416,{'Content-Range':'bytes */'+info.size});res.end();return}
    headers['Content-Range']='bytes '+range.start+'-'+range.end+'/'+info.size;
  }
  headers['Content-Length']=range?range.end-range.start+1:info.size;
  res.writeHead(range?206:200,headers);
  if(req.method==='HEAD'||!info.size){res.end();return}
  await pipeline(createReadStream(filename,range),res);
}

// Keep media outside the web root. Only the reviewed work IDs are routable.
function localPreviews(root){
  const {CATALOG_CLIPS_DIR:dir,CATALOG_EXTRA_CLIPS_DIR:extraDir}=process.env;
  if(!dir && !extraDir)return;
  const load=name=>JSON.parse(readFileSync(join(root,'data',name+'.json'),'utf8').replace(/^\uFEFF/,''));
  const data=load('catalog');
  if(data.localCatalog || data.internal)return;
  const works=new Set(data.nodes.map(n=>n.key));
  const routes=new Map(),extras=[];
  if(dir){
    const base=realpathSync(dir);
    for(const {id,kind,key} of load('clips')){
      if(kind==='预览片段' && id==='P_'+key && works.has(key) && /^(tv|movie)_[1-9]\d*$/.test(key))
        routes.set('/local-preview/'+key+'.mp4',[base,key.replace('_','/')+'.mp4']);
    }
  }
  if(extraDir){
    const base=realpathSync(extraDir);
    for(const key of ['tv_97317','tv_249188']){
      const path=key.replace('_','/')+'.mp4';
      if(!works.has(key))continue;
      routes.set('/local-preview/'+key+'.mp4',[base,path]);
      extras.push([key,join(base,path)]);
    }
  }
  const availableExtras=()=>extras.filter(([,path])=>{
    const info=lstatSync(path,{throwIfNoEntry:false});
    return info?.isFile() && info.size>0;
  }).map(([key])=>key);
  return {routes,availableExtras,enabled:!!dir};
}
function loopback(server,req){
  const local=address=>address==='127.0.0.1'||address==='::1';
  return local(server.address()?.address) && local(req.socket.remoteAddress) &&
    /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host);
}
export function createApp({webRoot=webDir,api=true}={}){
  const root=realpathSync(webRoot),catalog=api ? createCatalog(join(root,'data')) : null;
  const previews=api && localPreviews(root);
  const server=createServer(async(req,res)=>{
    try{
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Cross-Origin-Resource-Policy','same-origin');
      res.setHeader('Content-Security-Policy',"frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
      if(!['GET','HEAD'].includes(req.method)){
        res.setHeader('Allow','GET, HEAD');throw new ApiError(405,'仅支持读取。');
      }
      const path=decodePath(req.url);
      const local=previews && loopback(server,req);
      if(path.startsWith('/local-preview/')){
        const route=local && previews.routes.get(path);
        if(!route)throw new ApiError(404,'文件不存在。');
        return await serveFile(req,res,...route,true);
      }
      if(api&&path==='/data/catalog.json'){
        res.setHeader('X-Catalog-API','1');
        if(local && previews.enabled)res.setHeader('X-Catalog-Previews','1');
        if(local){
          const extras=previews.availableExtras();
          if(extras.length)res.setHeader('X-Catalog-Extra-Previews',extras.join(','));
        }
      }
      if(api&&path.startsWith('/api/')){
        const params=new URL(req.url,'http://localhost').searchParams;
        send(res,200,catalog.query(path,params));
      } else await serveFile(req,res,root,path);
    }catch(err){
      if(res.destroyed || res.headersSent){res.destroy();return}
      if(err instanceof ApiError)send(res,err.status,{error:err.message});
      else if(['ENOENT','ENOTDIR','EISDIR'].includes(err.code))send(res,404,{error:'文件不存在。'});
      else {console.error(err.message);send(res,500,{error:'服务暂时不可用。'})}
    }
  });
  server.once('close',()=>catalog?.close());
  return server;
}

if(import.meta.main ?? (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)){
  const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||4173);
  if(!Number.isInteger(port)||port<0||port>65535)throw new Error('请检查 PORT 参数。');
  const server=createApp();
  server.listen(port,host,()=>console.log('影视资源库 http://'+(host.includes(':')?'['+host+']':host)+':'+server.address().port+'/'));
  for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>server.close());
}
