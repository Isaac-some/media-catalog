// Exercise the deployed subdirectory and the development server through the same UI.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';

const browser = await chromium.launch({channel:'chrome',headless:true});
async function testSite(url, api) {
  const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>requests.push(r.url()));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
  page.setDefaultTimeout(10000);
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
  const first=selector=>page.locator(selector).first();
  const click=key=>first('[data-act="'+key+'"]:visible').click();
  const q=first('#q');
  const hits=()=>page.evaluate(()=>shownHits.length);
  const count=()=>page.evaluate(()=>selectedData().uses.length);
  const run=async text=>{
    await click('home');
    await q.fill(text);
    await q.press('Enter');
    return hits();
  };
  const download=async action=>{
    const [file]=await Promise.all([page.waitForEvent('download'),click(action)]);
    return (await readFile(await file.path(),'utf8')).replace(/^\uFEFF/,'');
  };
  await first('#main .showCard').waitFor({timeout:35000});
  assert.equal(await page.evaluate(()=>window.catalogApi),api);
  const go=key=>first('#main [data-act="go:'+key+'"]').click();
  await go('tv_210757');
  await go('tv_210757_1');
  const stills=page.locator('#main .singleEp img');
  assert.equal(await stills.count(),39);
  await page.waitForFunction(()=>document.querySelector('.singleEp img')?.naturalWidth>0);
  assert.ok(await stills.last().getAttribute('data-thumb'),'offscreen stills should wait for scrolling');
  await stills.last().scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>[...document.querySelectorAll('.singleEp img')].at(-1)?.naturalWidth>0);
  const matched=await page.evaluate(()=>[...document.querySelectorAll('.singleEp')].map(tile=>{
    const node=nodes[tile.dataset.episode],image=tile.querySelector('img');
    const url=image.dataset.thumb || image.getAttribute('src');
    return url===IMAGES[node.still] && url?.endsWith('.webp') ? url : null;
  }));
  assert.ok(matched.every(Boolean));
  assert.equal(new Set(matched).size,39);
  await run('风云天地 第1季');
  await first('.singleEp .coverCredit').waitFor();
  assert.equal(await page.evaluate(()=>shownHits.filter(x=>x.kind==='剧照').length),0);
  assert.equal(await count(),0);
  assert.equal(requests.filter(x=>x.endsWith('.mp4')).length,0);
  console.log(url,'✓ 剧照逐集对应、按需加载与整剧封面回退');
  await click('home');
  await q.click();
  await click('draftLookup:person');
  await first('#termInput').fill('张颂文');
  await page.locator('.termResult').filter({hasText:'张颂文'}).first().click();
  assert.match(await first('#queryTerms').innerText(),/张颂文/);
  assert.equal(requests.some(x=>x.includes('/api/suggest?')),api);
  await first('#commit').click();
  assert.ok(await hits()>0);
  assert.equal(await run('张颂文 海报'),0);
  assert.ok(await first('#main .related').isVisible());
  assert.ok(await run('张颂文 高叶 同集')>0);
  assert.equal(await page.evaluate(()=>shownHits.some(x=>(x.node||x).show.key==='tv_97317')),false);
  console.log(url,'✓ 演员词条、关联海报与同集交叉检索');
  assert.equal(await run('狂飙 1080p'),1);
  await click('verComplete');
  assert.equal(await hits(),0);
  await click('verComplete');
  assert.equal(await hits(),1);
  assert.equal(await run('狂飙 4K MP4'),0);
  assert.equal(await run('狂飙 4K'),39);
  await click('verComplete');
  assert.equal(await hits(),39);
  assert.equal(await run('绝命毒师 杜比视界'),1);
  assert.equal(await run('狂飙'),289);
  const batch=()=>click('verBatch:tv_210757');
  await batch();
  await first('[name=vbVersion][value^="1080"]').check();
  assert.match(await first('#vbGap').innerText(),/38 集/);
  await click('vbApply');
  assert.equal(await count(),1);
  await batch();
  await first('[name=vbVersion][value^="4K"]').check();
  await click('vbApply');
  assert.equal(await count(),39);
  await batch();
  await first('[name=vbMode][value=all]').check();
  await click('vbApply');
  assert.equal(await count(),40);
  console.log(url,'✓ 同一文件组合筛选、全剧覆盖、统一选版、缺版和全部版本');
  await click('export');
  await click('fldOpen');
  assert.equal(await page.locator('[data-fld]:checked').count(),0);
  await first('[data-fld="画质"]').hover();
  assert.match(await first('#fldTip').innerText(),/resolution/);
  const fields=['剧名','集号','TOS 地址','画质','特殊格式'];
  for(const label of fields)await first('[data-fld="'+label+'"]').check();
  await click('fldSave');
  const [header,...rows]=(await download('expCsv')).trimEnd().split(/\r?\n/);
  assert.equal(header,fields.map(f=>'"'+f+'"').join(','));
  assert.equal(rows.length,40);
  assert.equal(rows.filter(row=>row.includes('1080p')).length,1);
  assert.ok(rows.every(row=>row.includes('tos://demo-video-library/')));
  const data=JSON.parse(await download('expJson'));
  assert.equal(Object.keys(data.原件信息).length,40);
  assert.equal(data.用途明细.length,40);
  assert.equal(Object.keys(data.资源资料).length,41);
  assert.ok(Object.values(data.原件信息).every(f=>f.画质&&f['TOS 地址']&&f.特殊格式&&!f.格式));
  await page.keyboard.press('Escape');
  console.log(url,'✓ 手选字段、英文原名、CSV 与共享父级资料的 JSON');
  await run('狂飙 第1季');
  await first('[data-act^="vvOpen:"]:visible').click();
  const initial=await first('.vvChoice[aria-pressed=true]').innerText();
  await first('.vvChoice[aria-pressed=false]').click();
  assert.notEqual(await first('.vvChoice[aria-pressed=true]').innerText(),initial);
  await page.waitForFunction(()=>document.querySelector('video')?.readyState>=1,null,{timeout:30000});
  assert.ok(await page.evaluate(()=>Math.abs(document.querySelector('video').duration-5)<0.2));
  assert.equal(await count(),40);
  assert.deepEqual(errors,[]);
  console.log(url,'✓ 低清预览与切换版本不改变已选文件');
  await page.close();
}

async function serveAndTest(api) {
  const server=createApp(api?{}:{api:false,webRoot:resolve('dist')});
  const prefix=api?'':'/media-catalog';
  if(prefix)server.prependListener('request',req=>{
    req.url=req.url.startsWith(prefix+'/')?req.url.slice(prefix.length):'/missing';
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  try {await testSite('http://127.0.0.1:'+server.address().port+prefix+'/',api)}
  finally {server.close();server.closeAllConnections()}
}
try {
  if(process.env.DEMO_URL)await testSite(process.env.DEMO_URL,false);
  else {await serveAndTest(true);await serveAndTest(false)}
} finally {await browser.close()}
