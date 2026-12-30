import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, symlinkSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './index.mjs';

async function start(t,webRoot) {
  const server=createApp({webRoot});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections()}));
  const base='http://127.0.0.1:'+server.address().port;
  const request=(path,options)=>fetch(base+path,options);
  const get=async path=>{
    const res=await request(path);
    assert.equal(res.status,200,path);
    return res.json();
  };
  return {get,request};
}

test('项目样例 · 词条、同一原件和完整性',async t=>{
  const {request,get}=await start(t);
  const suggest=params=>get('/api/suggest?'+new URLSearchParams(params));
  const query=params=>get('/api/features?'+new URLSearchParams(params));
  await t.test('只按输入分批返回、按已有作品优先、同一演员跨剧去重',async()=>{
    const health=await get('/api/health');
    assert(health.ok && health.engine==='sqlite' && health.works>0 && health.features>0);
    for(const q of ['', '   ', '，《》'])assert.deepEqual((await suggest({q})).items,[]);
    const actor=(await suggest({q:'张颂文',field:'person'})).items[0];
    assert.equal(actor.identity,'1086250');
    assert.equal(actor.refs.length,14);
    assert.equal((await suggest({q:'１０８６２５０',field:'person'})).items[0].text,'张颂文');
    const co=(await suggest({q:'高',works:'tv_210757,tv_97317',field:'person'})).items[0];
    assert.equal(co.text,'高叶');assert.equal(co.scopeCount,2);
    const more=await suggest({q:'a',limit:200});
    assert.equal(more.items.length,20);assert.equal(more.hasMore,true);
    const page2=await suggest({q:'a',limit:10,offset:10});
    assert.deepEqual(more.items.slice(10),page2.items);
  });
  await t.test('剧、集、角色和文件都能查回确切身份',async()=>{
    const find=async(q,field)=>(await suggest({q,field})).items[0];
    assert.equal((await find('tt0903747','show')).text,'绝命毒师');
    assert.equal((await find('Breaking bad','show')).identity,'tv_1396');
    assert.equal((await find('玫瑰的名字（一）','episodeTitle')).nodeKey,'tv_97317_1_5');
    assert.equal((await find('Gao Qiqiang','role')).show,'狂飙');
    assert.equal((await find('M210757_VID101','file')).identity,'M210757_VID101');
    assert.equal((await suggest({q:'张颂文',field:'file'})).items.length,0);
    for(const path of ['/api/suggest?field=other&q=1','/api/suggest?q=a&limit=-1','/api/suggest?q=x&offset=bad','/api/features']){
      assert.equal((await request(path)).status,400);
    }
  });
  await t.test('新增作品可按中文名、原名、别名或编号命中，重名电影和剧集分开',async()=>{
    const {nodes}=JSON.parse(readFileSync(new URL('../web/data/catalog.json',import.meta.url),'utf8'));
    const titles=nodes.filter(n=>n.batch==='crime' && n.key.split('_').length===2);
    assert.equal(titles.filter(n=>n.mediaType==='tv').length,50);
    assert.equal(titles.filter(n=>n.mediaType==='movie').length,50);
    for(const n of titles) {
      const names=new Set([n.name,n.alt,n.key,...(n.aliases||[])]);
      for(const q of names) {
        const response=await suggest({q,field:'show'});
        const hit=response.items.find(i=>i.identity===n.key);
        assert(hit,q+' 应匹配 '+n.key);
        assert.equal(hit.mediaType,n.mediaType);
        assert.deepEqual(hit.refs,[n.key]);
      }
    }
    const named=async q=>(await suggest({q,field:'show'})).items.filter(i=>i.text==='唐人街探案');
    const tang=await named('唐人街探案');
    assert.equal(tang.length,2);
    assert(tang.some(i=>i.identity==='movie_373200' && i.detail.includes('2015')));
    assert(tang.some(i=>i.identity==='tv_97317' && i.detail.includes('2020')));
    assert.equal((await named('TMDB 373200'))[0].identity,'movie_373200');
    assert.equal((await named('IMDb tt5290882'))[0].identity,'movie_373200');
    const versions=(await suggest({q:'Shameless',field:'show'})).items;
    assert.deepEqual(versions.map(i=>i.identity).sort(),['tv_1906','tv_34307']);
  });
  await t.test('缺少入库规格时，演示视频不能证明正片符合指定格式',async()=>{
    for(const [work,count] of [['tv_97317',12],['tv_249188',16]]){
      const unfiltered=await query({work});
      assert.equal(unfiltered.coverage.hits,count);
      const filtered=await query({work,format:'mp4'});
      assert.equal(filtered.coverage.hits,0);
      assert.equal(filtered.total,0);
      assert.equal(filtered.complete,false);
    }
  });
  await t.test('原件同时满足格式与清晰度，覆盖全页，缺版不降级',async()=>{
    const work='tv_210757';
    const all=await query({work,limit:3});
    assert.equal(all.total,40);assert.equal(all.items.length,3);assert(all.hasMore);assert.equal(all.coverage.hits,39);
    const uhd=await query({work,quality:'4K',season:1,format:'MKV',edition:'普通版'});
    assert.equal(uhd.total,39);assert(uhd.complete);assert.deepEqual(uhd.coverage.gaps,[]);
    const hd=await query({work,quality:'1080p'});
    assert.equal(hd.total,1);assert.equal(hd.coverage.hits,1);assert.equal(hd.coverage.need,39);
    assert.equal(hd.coverage.gaps.length,38);assert(!hd.complete);
    assert.equal((await query({work,quality:'1080p',complete:true})).total,0);
    assert.equal((await query({work,quality:'4K',format:'mp4'})).total,0);
    const first=await query({work:'tv_1396',season:1,quality:'4K'});
    assert.equal(first.total,8);assert.equal(first.matchedEpisodes,7);
    assert.equal((await query({work:'tv_1396',season:1,edition:'杜比视界'})).total,1);
    assert((await query({work:'tv_1396',limit:100})).items.every(f=>f.season>0));
  });
});

test('本地数据更新、同名异人和静态文件',async t=>{
  const dir=mkdtempSync(fileURLToPath(new URL('./.fixture-',import.meta.url)));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const root=join(dir,'site'),data=join(root,'data');
  mkdirSync(data,{recursive:true});
  writeFileSync(join(root,'index.html'),'电影与剧集');
  const bytes=Buffer.from('abcdefghij');
  writeFileSync(join(root,'test.mp4'),bytes);
  writeFileSync(join(dir,'private.txt'),'private');
  symlinkSync(join(dir,'private.txt'),join(root,'outside'));
  const store=(name,obj)=>writeFileSync(join(data,name+'.json'),JSON.stringify(obj));
  const nodes=[
    {key:'tv_1',name:'样本',actors:[{id:1,name:'同名'}]},
    {key:'tv_1_1',name:'第一季',num:1},
    {key:'tv_1_1_1',name:'开篇',num:1,guests:[{id:2,name:'同名'}]},
  ];
  store('catalog',{nodes,files:[]});
  store('clips',[{key:'tv_1_1_1',id:'F',kind:'正片',quality:'4K',fmt:'mkv'}]);
  const {request,get}=await start(t,root);
  await t.test('同名演员按编号区分，未知总集数不能认定为整剧达标',async()=>{
    const {items}=await get('/api/suggest?q=同名&field=person');
    assert.deepEqual(items.map(i=>i.text).sort(),['同名（编号 1）','同名（编号 2）']);
    const before=await get('/api/features?work=tv_1');
    assert(!before.coverage.known && !before.complete);assert.equal(before.matchedEpisodes,1);
    nodes[0].name='新样本名称';nodes[0].actors=[];
    store('catalog',{nodes,files:[]});
    store('levels',{tv_1:{TMDB资料:{总集数:1}}});
    store('totals',{tv_1:{1:1}});
    assert.equal((await get('/api/suggest?q=同名')).items.length,1);
    assert.equal((await get('/api/suggest?q=新样本')).items[0].text,'新样本名称');
    assert((await get('/api/features?work=tv_1')).complete);
  });
  await t.test('静态文件缓存、视频片段与后缀、无效范围和站点边界',async()=>{
    const html=await request('/');
    assert.equal(await html.text(),'电影与剧集');
    assert.equal((await request('/',{headers:{'if-none-match':html.headers.get('etag')}})).status,304);
    const head=await request('/test.mp4',{method:'HEAD'});
    assert.equal(head.headers.get('content-type'),'video/mp4');assert.equal(await head.text(),'');
    for(const [range,want] of [['1-3','bcd'],['8-','ij'],['-3','hij'],['0-20','abcdefghij']]){
      const response=await request('/test.mp4',{headers:{Range:'bytes='+range}});
      assert.equal(response.status,206);assert.equal(await response.text(),want);
    }
    const bad=await request('/test.mp4',{headers:{Range:'bytes=10-'}});
    assert.equal(bad.status,416);assert.equal(bad.headers.get('content-range'),'bytes */10');
    for(const path of ['/outside','/.hidden','/..%2Fprivate.txt'])assert.equal((await request(path)).status,403);
    assert.equal((await request('/api/health',{method:'POST'})).status,405);
    assert.equal((await request('/missing')).status,404);
    assert.equal((await request('/%ZZ')).status,400);
  });
});
