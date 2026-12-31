// node tests/batch.mjs [site URL]. Without a URL, test the local development server.
// Set LIVE_EMBEDS=1 to also report provider frame HTTP responses. Never start playback.
import { applyFilters, openLookup, selectFilters } from './test-search.mjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';

const target = process.argv[2] || process.env.DEMO_URL;
const server = target ? null : createApp();
const browser = await chromium.launch({ channel: 'chrome' });

function verifyBatch({ nodes, files }) {
  const works = nodes.filter(n => n.batch === 'crime' && /^(tv|movie)_\d+$/.test(n.key));
  assert.equal(new Set(nodes.map(n => n.key)).size, nodes.length, '重复的作品或季集编号');
  assert.equal(works.length, 100);
  assert.equal(works.filter(w => w.mediaType === 'movie').length, 50);
  assert.equal(works.filter(w => w.mediaType === 'tv').length, 50);
  const ids = new Set(works.map(w => w.key));
  const children = nodes.filter(n => ids.has(n.key.split('_').slice(0,2).join('_')));
  assert.equal(children.filter(n => n.key.split('_').length === 3).length, 246);
  assert.equal(children.filter(n => n.key.split('_').length === 4).length, 3138);
  assert.equal(new Set(works.filter(w => w.collection).map(w => w.collection.id)).size, 17);
  for (const w of works) {
    assert.equal(w.key, w.mediaType + '_' + w.tmdb);
    assert.ok(w.name && w.alt && w.poster && w.onlineVideos?.length, w.key);
    assert.ok(w.mediaType === 'tv' || !nodes.some(n => n.key.startsWith(w.key+'_')), w.key);
  }
  const videos = works.flatMap(w => w.onlineVideos);
  assert.equal(videos.length, 352);
  assert.equal(videos.filter(v => v.embed === true).length, 351);
  assert.equal(videos.filter(v => v.embed === false).length, 1);
  assert.equal(new Set(videos.map(v => v.site + ':' + v.key)).size, 352);
  for (const v of videos) {
    assert.ok(v.name && v.type && ['YouTube','Vimeo'].includes(v.site));
    assert.ok(!files.some(f => f.id === v.key), v.key);
  }
  return works;
}

async function check(page, url) {
  const errors = [];
  const origin = new URL(url).origin;
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => {
    if (new URL(r.url()).origin === origin && r.status() >= 400) errors.push(r.status() + ' ' + r.url());
  });
  page.setDefaultTimeout(10000);
  const source = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/data/catalog.json'), {timeout:60000});
  await page.goto(url, {waitUntil:'domcontentloaded',timeout:60000});
  const catalog = await (await source).json();
  const works = verifyBatch(catalog);
  const allKeys = catalog.nodes.map(n => n.key).filter(k => /^(tv|movie)_\d+$/.test(k)).sort();
  await page.locator('#main .showCard').first().waitFor({timeout:45000});
  const input = page.locator('#q');
  const click = act => page.locator('[data-act="'+act+'"]:visible').first().click();
  async function enter(text) {
    await input.press('Control+a');
    await input.fill(text);
  }
  const open = async (w, field = 'name') => {
    const text = w[field];
    await click('home');
    await openLookup(page,'show',text);
    const candidate = page.locator('#preciseOptions button[data-field="show"][data-id="'+w.key+'"]');
    await candidate.first().waitFor();
    assert.equal(await candidate.count(), 1, '词条缺失 '+text+' '+w.key);
    if (field === 'name') {
      if (w.name === '无耻之徒') assert.ok((await candidate.innerText()).includes(w.date.slice(0,4)));
      await candidate.click();
      await applyFilters(page);
    } else {
      await page.locator('#modal [data-act=close]').click();
      await enter(text);
      await input.press('Enter');
      // 原名「24」还会匹配集号和其他作品的编号，不能假定目标总在第一页。
      const card = page.locator('#main [data-act="go:'+w.key+'"]').first();
      const next = page.locator('#main [data-act="worksNext"]:visible:enabled').first();
      for (let n=24; n<allKeys.length && !await card.isVisible() && await next.isVisible(); n+=24)
        await next.click();
      if (await card.isVisible()) await card.click();
    }
    const hero = page.locator('#main .levelHero');
    const online = hero.locator('[data-online-work="'+w.key+'"] button[data-online-key]').first();
    assert.ok(await online.isVisible(), '作品详情或预览入口缺失 '+text+' '+w.key);
    assert.equal(Number((await online.innerText()).match(/\d+\s*$/)?.[0]), w.onlineVideos.length, '视频条数不符 '+w.key);
    assert.ok((await hero.locator('h1').innerText()).includes(w.name), w.key);
    const key = await online.getAttribute('data-online-key');
    assert.ok(w.onlineVideos.some(v => v.key === key), '视频归属不符 '+w.key);
    const image = hero.locator('img').first();
    await image.evaluate(el => el.decode());
    assert.ok(await image.evaluate(el => el.naturalWidth > 0 && el.naturalHeight > 0), w.key);
    return online;
  };

  async function checkShelf(shelf) {
    const expected = allKeys.filter(k => shelf === 'all' || k.startsWith(shelf + '_'));
    assert.equal(expected.length, {all:123, tv:73, movie:50}[shelf]);
    const keys = [];
    for (let offset=0; offset<expected.length; offset+=24) {
      if (offset) await page.locator('#main [data-act="worksNext"]').first().click();
      const visible = await page.locator('#main .showCard .goShow').evaluateAll(
        rows => rows.map(r => r.dataset.act.slice('go:'.length)));
      assert.equal(visible.length, Math.min(24, expected.length - offset), shelf+' '+offset);
      keys.push(...visible);
      assert.ok(await page.locator('#side').isHidden());
      assert.equal(await page.locator('#side').textContent(), '');
      assert.doesNotMatch(await page.locator('#main').innerText(), /新入库|命中|搜索张颂文|常用检索/);
    }
    assert.deepEqual(keys.sort(), expected);
    assert.equal(await page.locator('#main [data-act="worksNext"]:visible:enabled').count(), 0);
  }
  await checkShelf('all');
  for (const shelf of ['tv','movie','all']) {
    await click('shelf:'+shelf);
    await checkShelf(shelf);
  }
  await page.goto(new URL('?example=crime', url).href, {waitUntil:'domcontentloaded',timeout:60000});
  await page.locator('#main .showCard').first().waitFor({timeout:45000});
  await checkShelf('all');
  console.log('✓ 首页和旧链接均分页覆盖 123 部作品，切换 73 部电视剧、50 部电影后可返回全部');
  for (const field of ['name','alt']) {
    for (const w of works) {
      try { await open(w, field); }
      catch (error) { throw new Error(w.key+' '+w[field]+' '+error.message, {cause:error}); }
    }
    console.log('✓ '+(field === 'name'?'中文名选词':'原名回车检索')+'、作品详情图和预览入口 '+works.length+'/100');
  }

  const duplicate = works.filter(w => w.name === '无耻之徒');
  assert.equal(duplicate.length, 2);
  await enter(duplicate[0].name);
  await input.press('Enter');
  for (const w of duplicate) assert.ok(await page.locator('#main [data-act="go:'+w.key+'"]').first().isVisible());
  await click('home');
  await openLookup(page,'show','唐人街探案');
  for (const [key,label] of [['tv_97317','电视剧'],['movie_373200','电影']]) {
    assert.ok((await page.locator('#preciseOptions button[data-field="show"][data-id="'+key+'"]').innerText()).includes(label));
  }
  await page.locator('#modal [data-act=close]').click();
  await enter('唐人街探案');
  await input.press('Enter');
  assert.deepEqual((await page.locator('#main .showCard .goShow').evaluateAll(
    rows => rows.map(r => r.dataset.act))).sort(),
    ['go:movie_1357305','go:movie_373200','go:movie_505513','go:movie_602666','go:tv_97317']);
  assert.equal(await input.inputValue(),'唐人街探案');
  assert.deepEqual(await page.evaluate(()=>termsFor(st).map(t=>t.key)),['keyword']);
  await selectFilters(page,'片名：唐人街探案');
  assert.deepEqual((await page.locator('#main .showCard .goShow').evaluateAll(
    rows => rows.map(r => r.dataset.act))).sort(), ['go:movie_373200','go:tv_97317']);
  await open(works.find(w => w.key === 'movie_238'));
  await page.locator('.collectionLinks [data-act="jump:movie_240"]').click();
  assert.ok(await page.locator('#main .levelHero [data-online-work="movie_240"]').isVisible());
  console.log('✓ 同名剧、同名电影和电视剧、合集内跳转');

  // Verify both providers and a link-only record. A blocked player must keep the source link.
  const live = process.env.LIVE_EMBEDS === '1';
  const provider = /^https:\/\/(?:www\.youtube(?:-nocookie)?\.com|player\.vimeo\.com)\//;
  if (live) page.on('response', r => {
    if (r.request().resourceType() === 'document' && provider.test(r.url()))
      console.log('播放器页面 HTTP',r.status(),new URL(r.url()).host);
  });
  else await page.route(provider, route => route.abort());
  const links = works.flatMap(w => w.onlineVideos.map(v => ({w,v})));
  const vimeo = links.filter(({v}) => v.site === 'Vimeo');
  assert.equal(vimeo.length, 3);
  // A positive oEmbed flag doesn't guarantee that a host permits embedding here.
  for (const {w,v} of [links.find(({v}) => v.site === 'YouTube' && v.embed),
    links.find(({v}) => !v.embed), ...vimeo]) {
    const site = v.site;
    const embed = v.embed && site === 'YouTube';
    await (await open(w)).click();
    const list = page.locator('#modal .onlineList button[data-online-key]');
    assert.deepEqual((await list.evaluateAll(rows => rows.map(r => r.dataset.onlineKey))).sort(),
      w.onlineVideos.map(item => item.key).sort(), w.key);
    const blocked = embed && !live && page.waitForEvent('requestfailed', request =>
      request.resourceType() === 'document' && request.url().includes('/embed/'+v.key));
    await page.locator('#modal .onlineList button[data-online-key="'+v.key+'"]').click();
    if (blocked) await blocked;
    const sourceLink = page.locator('#modal a[data-online-source]').first();
    assert.ok(await sourceLink.isVisible());
    const href = await sourceLink.getAttribute('href');
    assert.equal(href, site === 'YouTube' ? 'https://www.youtube.com/watch?v='+v.key : 'https://vimeo.com/'+v.key);
    const frame = page.locator('#modal iframe');
    assert.equal(await frame.count(), embed ? 1 : 0);
    if (embed) {
      const src = new URL(await frame.getAttribute('src'));
      assert.match(src.href, provider);
      assert.equal(src.pathname, '/embed/' + v.key);
      assert.notEqual(src.searchParams.get('autoplay'), '1');
      if (live) await frame.contentFrame().locator('body').waitFor({state:'attached', timeout:15000});
      assert.ok(await sourceLink.isVisible());
    }
    await page.keyboard.press('Escape');
    assert.equal(await frame.count(), 0);
    console.log('✓',w.name,site,embed?'嵌入及来源链接':'仅跳转');
  }

  const download = async act => {
    const [file] = await Promise.all([page.waitForEvent('download'),click(act)]);
    return (await readFile(await file.path(), 'utf8')).replace(/^\uFEFF/, '');
  };
  for (const key of ['movie_238','tv_186']) {
    const w = works.find(w => w.key === key);
    await open(w);
    await page.locator('#main .recordTitle').first().click();
    const detail = await page.locator('#modal').innerText();
    assert.ok(detail.includes(w.alt) && detail.includes(String(w.tmdb)), w.name);
    await page.keyboard.press('Escape');
    await click('export');
    await click('fldOpen');
    await click('fldNone');
    const fields = ['剧名','记录类型','用途','原名','TMDB 编号'];
    const movieFields = ['电影时长（分钟）','所属合集'];
    if (w.mediaType === 'movie') fields.push(...movieFields);
    else for (const label of movieFields) assert.equal(await page.locator('[data-fld="'+label+'"]').count(),0);
    for (const label of fields) await page.locator('[data-fld="'+label+'"]').check();
    await click('fldSave');
    const csv = await download('expCsv');
    const json = JSON.parse(await download('expJson'));
    assert.ok(csv.includes(w.alt) && csv.includes(w.name));
    const [head,first] = csv.split(/\r?\n/).map(line => line.split(',').map(s => s.replace(/^"|"$/g, '')));
    const expected = fields.map(f => f === '剧名' && w.mediaType === 'movie' ? '作品名' : f);
    assert.deepEqual([...head].sort(),expected.sort());
    if (w.mediaType === 'movie') {
      assert.equal(first[head.indexOf('电影时长（分钟）')],String(w.min));
      assert.equal(first[head.indexOf('所属合集')],w.collection.name);
      assert.equal(json.资源资料[key].时长分钟,w.min);
      assert.equal(json.资源资料[key].所属合集,w.collection.name);
    }
    assert.equal(json.资源资料[key].名称, w.name);
    assert.equal(json.资源资料[key].原名, w.alt);
    assert.equal(String(json.资源资料[key].TMDB编号),String(w.tmdb));
    assert.equal(json.范围,'命中清单');
    assert.ok(json.直接选取的资料编号.includes(key));
    assert.ok(json.用途明细.every(u => u.归属路径[0] === key && u.用途 !== '正片'));
    const [preview,...others] = json.用途明细.filter(u => u.用途 === '预览片段');
    assert.ok(preview && !others.length,'每部作品应只有一份模拟入库片段');
    assert.equal(preview.原件编号,'P_'+key);
    assert.deepEqual(preview.归属路径,[key]);
    assert.equal(preview.所属资料号,key);
    assert.ok(csv.includes('"预览片段"'));
    assert.doesNotMatch(csv+JSON.stringify(json), /https?:\/\/|onlineVideos|tos:\/\/|BV[\w]{10}/i);
    if (w.mediaType === 'movie') {
      assert.deepEqual(json.直接选取的资料编号,[key]);
      assert.deepEqual(json.用途明细.map(u=>u.用途).sort(),['背景图','海报','预览片段'].sort());
      assert.equal(Object.keys(json.原件信息).length,3);
      assert.equal(csv.trimEnd().split(/\r?\n/).length,5,'表头和四条命中');
    } else assert.ok(json.直接选取的资料编号.some(k => k.split('_').length === 4));
    await page.keyboard.press('Escape');
    // 只勾选预览片段和所需字段。导出地址不能指向播放器，不能假定季号、集号。
    await click('kind:预览片段');
    await click('selHere');
    await click('export');
    await click('fldOpen');
    await click('fldNone');
    for (const label of ['剧名','季号','集号','原件编号','用途','TOS 地址'])
      await page.locator('[data-fld="'+label+'"]').check();
    await click('fldSave');
    const clipCsv = await download('expCsv');
    const clipJson = JSON.parse(await download('expJson'));
    const address = 'tos://demo-video/'+w.mediaType+'/'+w.tmdb+'.mp4';
    assert.equal(clipJson.范围,'本次已选');
    assert.deepEqual(clipJson.直接选取的资料编号,[]);
    assert.deepEqual(clipJson.用途明细,[preview]);
    assert.deepEqual(clipJson.原件信息,{[preview.原件编号]:{'TOS 地址':address}});
    assert.deepEqual(clipCsv.trimEnd().split(/\r?\n/),[
      '"'+(w.mediaType==='movie'?'作品名':'剧名')+'","季号","集号","原件编号","用途","TOS 地址"',
      '"'+w.name+'","","","'+preview.原件编号+'","预览片段","'+address+'"',
    ]);
    await page.keyboard.press('Escape');
    await click('selHere');
    console.log('✓',w.name,'资料、CSV 和伴随 JSON，片段仅一份，模拟地址与平台链接分离');
  }
  await selectFilters(page,'张颂文 狂飙 第1季 第5集 正片 4K');
  assert.equal(await page.locator('#main .resourceLine[data-asset="V0005"]').count(),1);
  assert.deepEqual(errors,[]);
  console.log('✓ 原有单集交叉查询，未发现站内请求或页面错误');
}

try {
  if (server) {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
  }
  const page = await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  await check(page,target || 'http://127.0.0.1:'+server.address().port+'/');
} finally {
  await browser.close();
  server?.close();
  server?.closeAllConnections();
}
