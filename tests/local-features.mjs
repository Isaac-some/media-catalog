// Run on the local sample machine with CATALOG_CLIPS_DIR set. No video is copied or published.
import { selectFilters } from './test-search.mjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';

assert(process.env.CATALOG_CLIPS_DIR, 'Set CATALOG_CLIPS_DIR to the local tv/movie sample directory');
const server = createApp(), staticSite = createApp({api:false});
const browser = await chromium.launch({channel:'chrome'});
async function start(s) {
  s.listen(0, '127.0.0.1');
  await once(s, 'listening');
  return 'http://127.0.0.1:' + s.address().port + '/';
}
try {
  const page = await browser.newPage({viewport:{width:1440,height:900}, acceptDownloads:true});
  const local = await start(server), plain = await start(staticSite);
  await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:')
    ? route.continue() : route.abort());
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => {
    if (r.resourceType() === 'media' || /\.mp4/.test(r.url())) requests.push(new URL(r.url()).pathname);
  });
  page.setDefaultTimeout(7000);
  const click = action => page.locator('[data-act="' + action + '"]:visible').first().click();
  const load = async url => {
    await page.goto(url);
    await page.locator('#main .showCard').first().waitFor();
  };
  const search = async query => {
    const n = requests.length;
    await click('home');
    await selectFilters(page,query);
    assert.equal(requests.length,n);
    assert.equal(await page.locator('video, iframe').count(),0);
  };
  const snapshot = () => page.evaluate(() => clips.map(x=>[x.id,x.kind,x.key,expAddress(x)]));
  await load(plain);
  const inventory = await snapshot();
  const paths = () => page.evaluate(() => clips.map(x=>[x.id,vvSource(x)]));
  const original = new Map(await paths());
  await load(local);
  assert.deepEqual(await snapshot(),inventory);
  const extra = await page.evaluate(() => window.catalogExtraPreviews);
  const own = new Set(['tv_210757','tv_1396',...extra]);
  const current = new Map(await paths());
  let count = 0, matching = 0;
  for (const [id,kind,key] of inventory) {
    if (kind !== '正片') {
      assert.equal(current.get(id),original.get(id),id);
      continue;
    }
    const work = key.split('_').slice(0,2).join('_');
    assert.match(original.get(id),/^\.\/assets\/clips\/V\d+\.mp4$/);
    assert.equal(current.get(id),'/local-preview/' + (own.has(work) ? work : 'tv_210757') + '.mp4');
    if (own.has(work)) matching++;
    count++;
  }
  assert.equal(count,140);
  assert.equal(requests.length,0);
  console.log('✓',count,'正片映射，其中同作品',matching,'项。无预加载，其他素材和导出归属不变');

  for (const [work,title,id] of [
    ['tv_210757','狂飙','V0001'], ['tv_1396','绝命毒师','V0107'],
    ['tv_249188','看不见影子的少年','V0249'], ['tv_97317','唐人街探案 电视剧','V0040'],
  ]) {
    await search(title + ' 第1季 第1集 正片');
    const before = requests.length;
    const line = page.locator('.resourceLine[data-asset="'+id+'"]');
    assert.match(await line.innerText(), own.has(work) ? /作品片段/ : /借用演示/);
    await line.locator('.textBtn').click();
    await page.waitForFunction(() => document.querySelector('#modal video')?.currentTime > .15);
    const video = page.locator('#modal video');
    const metrics = await video.evaluate(v=>[v.muted,v.controls,v.videoWidth>0,v.webkitAudioDecodedByteCount>0]);
    assert.deepEqual(metrics,[false,true,true,true]);
    assert.equal(await video.getAttribute('src'),current.get(id));
    assert.deepEqual(requests.slice(before),[current.get(id)],id);
    assert.equal(await page.locator('#modal a[download]').count(),0);
    const text = await page.locator('#modal').innerText();
    assert.doesNotMatch(text,/5 秒演示|低清演示|无声|192 × 108/);
    assert.match(text,own.has(work) ? /作品片段 · 未对应具体集号/ : /借用演示 · 非本片/);
    if (id === 'V0001') {
      await click('vvSwitch:M210757_VID101');
      assert.equal(await video.getAttribute('src'), current.get(id));
      assert.equal(requests.length,before+1);
      assert.equal(await page.locator('#modal .vvChoice[aria-pressed=true]').getAttribute('data-act'),'vvSwitch:M210757_VID101');
    }
    if (id === 'V0040') await page.locator('#modal [data-pick="V0040"]').click();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('video').count(),0);
  }
  await click('export');
  await click('fldOpen');
  for (const label of ['原件编号','用途','TOS 地址']) await page.locator('[data-fld="'+label+'"]').check();
  await click('fldSave');
  const [download] = await Promise.all([page.waitForEvent('download'),click('expCsv')]);
  const csv = await readFile(await download.path(),'utf8');
  assert.match(csv,/V0040.*正片.*tos:\/\/demo-video-library\/tv_97317_1_1\/V0040.mp4/);
  assert.doesNotMatch(csv,/local-preview|tv_210757|P_tv/);
  await page.keyboard.press('Escape');
  console.log('✓ 四部剧点击播放原声、同集切版不重载、借片勾选和导出仍指向原件');

  await search('狂飙 第1季 第1集 正片');
  await page.route('**/local-preview/tv_210757.mp4',route=>route.abort());
  await click('watch:V0001');
  await page.waitForFunction(() => document.querySelector('#modal video')?.currentTime > .15);
  assert.match(await page.locator('#modal .sampleNote').innerText(),/借用《绝命毒师》.*非《狂飙》正片/);
  await page.keyboard.press('Escape');
  await page.route('**/local-preview/tv_1396.mp4',route=>route.abort());
  await click('watch:V0001');
  await page.locator('#modal [role=status]').waitFor();
  assert.equal(await page.locator('video').count(),0);
  assert.ok(requests.every(path=>path.startsWith('/local-preview/')));
  assert.deepEqual(errors,[]);
  console.log('✓ 本片异常后改为明确标注的借用片段，均不可用时停止尝试，保留选择入口');
} finally {
  await browser.close();
  for (const s of [server,staticSite]) { s.close(); s.closeAllConnections(); }
}
