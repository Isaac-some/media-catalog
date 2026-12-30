// Exercise the real UI and downloads without contacting an external player in CI.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';

const target = process.env.DEMO_URL;
const server = target ? null : createApp();
const browser = await chromium.launch({channel:'chrome'});
try {
  if (server) {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
  }
  const url = target || 'http://127.0.0.1:' + server.address().port + '/';
  const page = await browser.newPage({ viewport: {width:1440,height:900}, acceptDownloads:true });
  page.setDefaultTimeout(15000);
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const u = new URL(request.url());
    if (u.hostname === 'player.bilibili.com' || request.resourceType() === 'media' ||
        /\.mp4$/i.test(u.pathname)) requests.push(u);
  });
  await page.route(/^https:\/\/(?:player\.bilibili|www\.youtube-nocookie|player\.vimeo)\.com\//,
    r => r.fulfill({contentType:'text/html',body:'<body>Test player</body>'}));
  const catalog = page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/data/catalog.json'), {timeout:60000});
  const source = page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/data/clips.json'), {timeout:60000});
  await page.goto(url, {waitUntil:'domcontentloaded', timeout:60000});
  const works = (await (await catalog).json()).nodes.filter(n=>n.batch === 'crime');
  const previews = (await (await source).json()).filter(x=>x.kind === '预览片段');
  assert.equal(previews.length,100);
  assert.deepEqual(previews.map(x=>x.key).sort(), works.map(w=>w.key).sort());
  const byKey = new Map(previews.map(x=>[x.key,x]));
  const click = act => page.locator('[data-act="'+act+'"]:visible').first().click();
  const search = async text => {
    const input=page.locator('#q');
    await input.press('Control+a');
    await input.fill(text);
    await input.press('Enter');
  };
  const download = async act => {
    const [file] = await Promise.all([page.waitForEvent('download'),click(act)]);
    return (await readFile(await file.path(),'utf8')).replace(/^\uFEFF/,'');
  };
  await page.locator('#main .showCard').first().waitFor({timeout:60000});
  const previewIds=[];
  for (let offset=0; offset<123; offset+=24) {
    if (offset) await page.locator('#main [data-act="worksNext"]').first().click();
    assert.equal(await page.locator('#main .showCard').count(),Math.min(24,123-offset));
    previewIds.push(...await page.locator('#main .showCard [data-act^="watch:P_"]').evaluateAll(
      items=>items.map(el=>el.dataset.act.slice('watch:'.length))));
    assert.equal(await page.locator('iframe, video, input[webkitdirectory]').count(),0);
  }
  assert.deepEqual(previewIds.sort(),previews.map(x=>x.id).sort());
  await search('张颂文 预览片段');
  assert.equal(await page.locator('#main .tab.on strong').innerText(),'2');
  await search('预览片段');
  assert.equal(await page.locator('#main .tab.on strong').innerText(),'100');
  assert.equal(await page.locator('iframe, video').count(),0);
  assert.equal(requests.length,0);
  console.log('✓ 首页、演员交叉检索、全部片段均无播放器或视频请求');
  // Download all 100, including the ones outside the first screen of cards.
  await click('export');
  await click('fldOpen');
  await click('fldNone');
  for (const label of ['季号','集号','原件编号','用途','TOS 地址'])
    await page.locator('[data-fld="'+label+'"]').check();
  await click('fldSave');
  const csv = await download('expCsv');
  const jsonText = await download('expJson');
  assert.doesNotMatch(csv + jsonText,/https?:\/\/|file:\/\/|blob:|bvid|BV\w{10}|\/Users\/|onlineVideos|assets\/previews\//);
  const list = JSON.parse(jsonText);
  assert.equal(list.范围,'命中清单');
  assert.deepEqual(list.直接选取的资料编号,[]);
  assert.equal(list.用途明细.length,100);
  assert.equal(Object.keys(list.原件信息).length,100);
  const [header,...rows] = csv.trimEnd().split(/\r?\n/);
  assert.equal(header,'"季号","集号","原件编号","用途","TOS 地址"');
  const expected = [];
  for (const w of works) {
    const id = 'P_'+w.key;
    const address='tos://demo-video/'+w.mediaType+'/'+w.tmdb+'.mp4';
    assert.deepEqual(list.原件信息[id],{'TOS 地址':address});
    const usage=list.用途明细.find(x=>x.原件编号===id);
    assert.deepEqual(usage.归属路径,[w.key]);
    assert.equal(usage.用途,'预览片段');
    expected.push('"","","'+id+'","预览片段","'+address+'"');
  }
  assert.deepEqual(rows.sort(),expected.sort());
  await page.keyboard.press('Escape');
  assert.equal(requests.length,0);
  console.log('✓ 100/100 条 CSV 与 JSON 的作品归属、空季集号、模拟 TOS 地址一致');
  const clip=byKey.get('movie_238');
  await page.goto(new URL('?work=movie_238',url).href,{waitUntil:'domcontentloaded',timeout:60000});
  const play = page.locator('.levelHero [data-act="watch:'+clip.id+'"]');
  await play.waitFor({timeout:60000});
  assert.ok(await page.locator('#side').isHidden());
  assert.equal(await page.locator('#side').textContent(),'');
  assert.equal(requests.length,0);
  await play.click();
  await page.locator('#modal iframe').contentFrame().getByText('Test player').waitFor();
  assert.equal(requests.length,1);
  const frame = requests[0];
  assert.equal(frame.origin,'https://player.bilibili.com');
  assert.equal(frame.searchParams.get('bvid'),clip.bvid);
  assert.equal(await page.locator('#modal [data-online-source]').getAttribute('href'),
    'https://www.bilibili.com/video/'+clip.bvid+'/');
  const pick = page.locator('#modal [data-pick="'+clip.id+'"]');
  for (const value of ['true','false','true']) {
    await pick.click();
    assert.equal(await pick.getAttribute('aria-checked'),value);
  }
  await page.locator('#modal [data-act="online:movie_238"]').click();
  assert.equal(await page.locator('#modal .onlineRow').count(),26);
  assert.equal(await page.locator('iframe[src*="bilibili.com"]').count(),0);
  await click('close');
  assert.equal(await page.locator('iframe, video').count(),0);
  await play.click();
  await click('close');
  assert.equal(await page.locator('iframe, video').count(),0);
  await click('export');
  await click('fldOpen');
  await click('fldNone');
  await page.locator('[data-fld="TOS 地址"]').check();
  await click('fldSave');
  const selected = JSON.parse(await download('expJson'));
  assert.equal(selected.范围,'本次已选');
  assert.deepEqual(selected.原件信息,{[clip.id]:{'TOS 地址':'tos://demo-video/movie/238.mp4'}});
  assert.deepEqual(errors,[]);
  console.log('✓ 单次加载、切换来源、关闭释放、播放器勾选与取消、导出已选');
} finally {
  await browser.close();
  server?.close();
}
