// Check what the public static site actually serves, including the video source.
import {chromium} from 'playwright';
import {createApp} from '../server/index.mjs';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {strict as assert} from 'node:assert';
const target=process.env.BASE_URL;
const site=target?null:createApp({api:false,webRoot:'dist'});
const browser=await chromium.launch({channel:'chrome'});
try {
  if (site) {site.listen(0,'127.0.0.1');await once(site,'listening')}
  const url=new URL(target||'http://127.0.0.1:'+site.address().port+'/');
  const page=await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  const media=[],errors=[];
  page.on('request',r=>{if(r.resourceType()==='media'||r.url().includes('/local-preview/')) media.push(r.url())});
  page.on('pageerror',e=>errors.push(e.message));
  const click=a=>page.locator('[data-act="'+a+'"]:visible').first().click();
  url.search=new URLSearchParams({q:'狂飙 第1季 第5集 正片 4K'});
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:60000});
  const line=page.locator('.resourceLine[data-asset]').first();
  await line.waitFor({timeout:60000});
  const [descriptions,counts,local]=await page.evaluate(()=>[
    ['tv_210757','tv_210757_1','tv_210757_1_5'].map(key=>nodes[key].desc),
    [0,1,2].map(level=>DATA.nodes.filter(n=>n.lv===level&&n.desc).length),window.catalogPreviews
  ]);
  assert.deepEqual(counts,[123,223,3516]);
  assert.equal(new Set(descriptions).size,3);
  assert.equal(local,false);
  assert.deepEqual(media,[]);
  await click('detail:tv_210757_1_5');
  assert.equal(await page.locator('.fullSynopsis p').innerText(),descriptions[2]);
  await page.keyboard.press('Escape');
  await line.locator('.textBtn').click();
  await page.waitForFunction(()=>document.querySelector('#modal video')?.currentTime>.1);
  const [path,sec,audio]=await page.locator('#modal video').evaluate(v=>[v.currentSrc,v.duration,v.webkitAudioDecodedByteCount]);
  assert.ok(path.startsWith(new URL('./assets/clips/V',url).href));
  assert.ok(Math.abs(sec-5)<.1);
  assert.equal(audio,0);
  assert.deepEqual([...new Set(media)],[path]);
  await page.keyboard.press('Escape');
  await click('export');
  await click('fldOpen');
  for(const col of ['剧简介','季简介','单集简介','TOS 地址'])await page.locator('[data-fld="'+col+'"]').check();
  await click('fldSave');
  const [file]=await Promise.all([page.waitForEvent('download'),click('expCsv')]);
  const csv=await readFile(await file.path(),'utf8');
  for(const d of descriptions)assert(csv.includes(d.replaceAll('"','""')));
  assert.match(csv,/tos:\/\/demo-video-library\/tv_210757_1_5\//);
  assert.doesNotMatch(csv,/local-preview|https?:\/\/|file:\/\//);
  assert.deepEqual(errors,[]);
  console.log('✓ 官方简介分层展示，三层简介和模拟地址可导出，公开正片仅点播 5 秒无声演示',new URL(path).pathname);
} finally {
  await browser.close();
  site?.close();
}
