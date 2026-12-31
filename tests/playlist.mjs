// BASE_URL may point at an existing local server or a deployed subdirectory.
// Without a URL, start a temporary server with the public demo data.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';

const dramas = ['tv_104960','tv_73386','tv_225008'];
const films = ['movie_373200','movie_505513','movie_602666','movie_1357305'];
const expected = new Map([
  ['秦昊 林鹏', [16, dramas]],
  ['王宝强 刘昊然', [25, ['tv_97317', ...films]]],
  ['古天乐 吴彦祖', [8, ['movie_24889','movie_16657']]],
  ['余文乐 曾志伟', [12, ['movie_10775','movie_11647','movie_14310']]],
  ['唐人街探案 电视剧', [41, ['tv_97317']]],
  ['唐人街探案 电影', [4, ['movie_373200']]],
  ['教父 马龙·白兰度 预览片段', [1, ['movie_238']]],
  ['王宝强 刘昊然 电影 预览片段', [4, films]],
  ['秦昊 林鹏 电视剧 预览片段', [3, dramas]],
  ['张颂文 高叶', [258, ['tv_210757','tv_97317']]],
  ['张颂文 高叶 同集', [201, ['tv_210757']]],
  ['秦昊 林鹏 同集', [0, []]],
  ['张颂文 唐人街探案 电视剧 客串', [15, ['tv_97317']]],
  ['张颂文 海报', [40, ['tv_210757','tv_32079','tv_286192','tv_79096','tv_97317','tv_104960','tv_195378',
    'tv_233958','tv_249188','tv_251599','tv_252904','tv_292277','tv_309609','tv_279155']]],
  ['绝命毒师 第1季 第1集 剧照', [13, ['tv_1396']]],
  ['绝命毒师 第1季 第1集 剧照 宽度≥1920', [10, ['tv_1396']]],
  ['狂飙 第1季 第5集 正片 4K', [1, ['tv_210757']]],
  ['狂飙 第1季 第5集 正片 1080p', [0, []]],
]);

const target = process.env.BASE_URL || process.argv[2];
const server = target ? null : createApp();
const browser = await chromium.launch({channel:'chrome'});
try {
  if (server) {
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
  }
  const base = new URL(target || 'http://127.0.0.1:' + server.address().port + '/');
  if (!base.pathname.endsWith('/') && !base.pathname.endsWith('.html')) base.pathname += '/';
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const errors = [], media = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => {
    if (r.resourceType()==='media' || /\.mp4(?:$|\?)/i.test(r.url()) ||
        /^(player\.bilibili|www\.youtube-nocookie|player\.vimeo)\.com$/.test(new URL(r.url()).hostname))
      media.push(r.url());
  });
  const panel = page.locator('#modal.demoDialog[open]');
  const trigger = page.locator('#demoPlaylist');
  const visit = async params => {
    const url = new URL(base);
    url.search = new URLSearchParams(params);
    await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:60000});
    await trigger.waitFor({timeout:60000});
  };
  const snapshot = () => page.evaluate(() =>
    [st.raw,st.mode,st.node?.key,st.workPage,[...resultKeys],[...st.batch],st.history.length]);
  const verify = async (query, label) => {
    const [count, ids] = expected.get(query);
    // Derive ownership from the actual export scope. Never reuse the playlist summary.
    const result = await page.evaluate(() => {
      const owners = new Set([...resultKeys].map(k => nodes[k.startsWith('[') ? JSON.parse(k)[1] : k].show));
      return {
        raw:st.raw, count:shownHits.length, selected:st.batch.size,
        owners:[...owners].map(w=>w.key), names:[...owners].map(w=>w.name),
        episodes:shownHits.filter(x=>x.isNode && x.lv===2).map(x=>x.num),
        previews:shownHits.filter(x=>x.kind==='预览片段').length,
      };
    });
    assert.equal(result.raw,query);
    assert.equal(result.selected,0,query);
    assert.equal(result.count,count,query);
    assert.deepEqual(result.owners.sort(),[...ids].sort(),query);
    if (label) {
      assert.ok(label.includes(ids.length+' 部 · '+count+' 条命中'),query);
      for (const name of result.names) assert.ok(label.includes(name),query+' '+name);
    }
    if (query.endsWith('客串')) assert.deepEqual(result.episodes,[5,6,7,8]);
    if (query.endsWith('预览片段')) assert.equal(result.previews,count,query);
    assert.equal(await page.locator('iframe, video').count(),0);
  };

  await visit({demo:'playlist'});
  await panel.waitFor();
  const groups = panel.locator('[data-demo-group]');
  assert.equal(await groups.count(),4);
  const seen = new Set();
  for (let i=0; i<4; i++) {
    const before = await snapshot();
    await groups.nth(i).click();
    assert.deepEqual(await snapshot(),before);
    const rows = panel.locator('.demoList .demoCase');
    const size = await rows.count();
    for (let j=0; j<size; j++) {
      const row = rows.nth(j);
      const button = row.locator('[data-demo-query]');
      const query = await button.getAttribute('data-demo-query');
      assert.ok(expected.has(query) && !seen.has(query),query);
      seen.add(query);
      assert.equal((await row.locator('.demoTerms span').allTextContents()).join(' '),query);
      const label = await row.locator('.demoMatches').textContent();
      await button.click();
      assert.equal(await panel.count(),0);
      await verify(query,label);
      const old = await snapshot();
      await trigger.click();
      assert.deepEqual(await snapshot(),old);
    }
  }
  assert.equal(seen.size,expected.size);
  console.log('✓ 18 条片单逐项检索，作品归属与数量一致，打开片单不改变筛选和选择');
  await panel.locator('.demoGuide [data-demo-query="预览片段"]').click();
  assert.deepEqual(await page.evaluate(()=>[st.raw,shownHits.length,
    new Set(shownHits.filter(x=>x.kind==='预览片段').map(x=>x.node.key)).size]),['预览片段',100,100]);
  for (const q of ['王宝强 刘昊然 电影 预览片段','狂飙 第1季 第5集 正片 1080p']) {
    await visit({q});
    assert.equal(await panel.count(),0);
    await verify(q);
  }
  // Search conditions constrain the result set. Tabs only change the visible subset.
  const tab = kind => page.locator('#main [data-act="kind:'+kind+'"]');
  const types = page.locator('#queryTerms [data-field="type"]');
  const catalog = ['电影','海报','背景图','预览片段'];
  async function checkScope(filters, visible = filters.length ? filters : catalog) {
    const allowed = filters.length ? filters : catalog;
    assert.deepEqual((await types.allTextContents()).sort(),filters.map(f=>'资源类型：'+f).sort());
    for (const kind of ['全部', ...catalog]) {
      const count = kind === '全部' ? allowed.length : Number(allowed.includes(kind));
      assert.equal(await tab(kind).locator('small').innerText(),String(count),kind);
      assert.equal(await tab(kind).isDisabled(),count === 0,kind);
    }
    assert.deepEqual(await page.evaluate(()=>shownHits.map(x=>x.kind).sort()),[...visible].sort());
    assert.equal(await page.evaluate(()=>resultScope().total),visible.length);
  }
  await trigger.click();
  await panel.locator('[data-demo-group="1"]').click();
  await panel.locator('[data-demo-query="教父 马龙·白兰度 预览片段"]').click();
  await checkScope(['预览片段']);
  await tab('全部').click();
  await checkScope(['预览片段']);
  await types.locator('svg').click();
  await page.locator('#commit').click();
  await checkScope([]);
  for (const kind of ['海报','背景图']) {
    await tab(kind).click();
    await checkScope([], [kind]);
  }
  await tab('全部').click();
  await checkScope([]);
  await page.locator('#main [data-act="filter"]').click();
  const pair = ['海报','预览片段'];
  for (const name of pair) await page.locator('#filters input[name="type"][value="'+name+'"]').check();
  await page.locator('#filters button[type="submit"]').click();
  await checkScope(pair);
  await tab('海报').click();
  await checkScope(pair, ['海报']);
  await tab('全部').click();
  await checkScope(pair);
  console.log('✓ 教父单类型 1→1、移除后 4、双类型 2→1→2，分类切换保留检索条件和导出范围');
  assert.deepEqual(errors,[]);
  assert.deepEqual(media,[]);
  console.log('✓ 全部预览片段、交叉检索和零结果直达链接可用，浏览未请求播放器或视频');
} finally {
  await browser.close();
  server?.close();
  server?.closeAllConnections();
}
