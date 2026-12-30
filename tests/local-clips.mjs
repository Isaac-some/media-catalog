// CI uses only two existing public demo clips. CLIP_ROOT opts into a local, read-only package.
// With DEMO_URL, only the clips subdirectory is ever selected, never the full package.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';

const target = process.env.DEMO_URL;
const real = process.env.CLIP_ROOT;
const root = real ? resolve(real) : await mkdtemp(join(tmpdir(), 'catalog-clips-'));
const samples = [
  { key: 'movie_238', query: '教父', clip: 'V0001' },
  { key: 'tv_1396', query: 'Breaking Bad', clip: 'V0002' },
];
const clipPath = key => 'videos/clips/' + key.replace('_', '/') + '.mp4';
async function fixture() {
  const rows = ['media_type,tmdb_id,clip_status,clip_file,file_size_bytes,title'];
  for (const { key, clip } of samples) {
    const [kind, id] = key.split('_');
    const path = clipPath(key);
    await mkdir(join(root, 'videos/clips', kind), { recursive: true });
    await copyFile(new URL('../web/assets/clips/' + clip + '.mp4', import.meta.url), join(root, path));
    rows.push([kind, id, '已完成', path, (await stat(join(root, path))).size, '"样片,仅本地"'].join(','));
  }
  await mkdir(join(root, 'data'));
  await writeFile(join(root, 'data/short_clips.csv'), '\uFEFF' + rows.join('\r\n'));
}

async function check(page, url) {
  const errors = [];
  const origin = new URL(url).origin;
  page.setDefaultTimeout(15000);
  page.on('pageerror', e => errors.push(e.message));
  // Abort any unexpected network traffic before it can leave the test browser.
  let attached = false;
  await page.route(/^https?:/, route => {
    const r = route.request();
    const u = new URL(r.url());
    const thumbnail = !u.search && /\/assets\/images\/[0-9a-f]+\.webp$/.test(u.pathname);
    if (u.origin !== origin || r.method() !== 'GET' || /\.mp4$/i.test(u.pathname) || (attached && !thumbnail)) {
      errors.push('Unexpected ' + r.method() + ' (' + r.resourceType() + ')');
      return route.abort();
    }
    return route.continue();
  });
  await page.addInitScript(() => {
    const created = URL.createObjectURL.bind(URL);
    const revoked = URL.revokeObjectURL.bind(URL);
    window.clipAudit = { count: 0, active: new Map(), players: 0 };
    URL.createObjectURL = file => {
      const url = created(file);
      if (file instanceof File || file.type.startsWith('video/')) {
        clipAudit.count++;
        clipAudit.active.set(url, file.size);
      }
      return url;
    };
    URL.revokeObjectURL = url => {
      clipAudit.active.delete(url);
      revoked(url);
    };
    new MutationObserver(events => {
      for (const event of events) {
        for (const node of event.addedNodes) {
          if (node instanceof Element) clipAudit.players += node.matches('video') ? 1 : node.querySelectorAll('video').length;
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
  const click = act => page.locator('[data-act="' + act + '"]:visible').first().click();
  const quiet = async plays => {
    assert.equal(await page.locator('video').count(), 0);
    assert.deepEqual(await page.evaluate(() => [clipAudit.count, clipAudit.active.size, clipAudit.players]), [plays, 0, plays]);
    assert.deepEqual(errors, []);
  };
  const search = async ({ key, query }) => {
    await click('home');
    await page.locator('#q').fill(query);
    await page.locator('#q').press('Enter');
    await page.locator('.levelHero [data-online-work="' + key + '"]').waitFor();
    return page.evaluate(() => ({
      hits: shownHits.map(x => x.id), selection: [...resultScope().keys], features: byKind['正片'],
    }));
  };
  async function downloadList() {
    await click('export');
    await click('fldOpen');
    await click('fldAll');
    await click('fldSave');
    const result = [];
    for (const action of ['expCsv', 'expJson']) {
      const [file] = await Promise.all([page.waitForEvent('download'), click(action)]);
      result.push(await readFile(await file.path(), 'utf8'));
    }
    await page.keyboard.press('Escape');
    return result;
  }
  const source = page.waitForResponse(r => new URL(r.url()).pathname.endsWith('/data/catalog.json'), {timeout:60000});
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const catalog = await (await source).json();
  const expected = (real ? catalog.nodes.filter(n => n.batch === 'crime') : samples).map(n => n.key).sort();
  assert.equal(expected.length, real ? 100 : 2);
  await page.locator('#main .showCard').first().waitFor({ timeout: 45000 });
  assert.equal(await page.locator('#main .showCard').count(), 123);
  assert.equal(await page.locator('[data-act^="localPlay:"]').count(), 0);
  await quiet(0);
  const movie = await search(samples[0]);
  const beforeExport = await downloadList();
  const series = await search(samples[1]);
  await click('home');
  await quiet(0);
  console.log('✓ 首页和中外文检索均未请求 MP4、创建本地视频地址或播放器');

  await click('localClips');
  attached = true;
  await page.locator('#clipDirectory').setInputFiles(real && target ? join(root, 'videos/clips') : root);
  await page.locator('#clipStatus').filter({ hasText: '已关联 ' + expected.length + ' 部作品' }).waitFor();
  await page.keyboard.press('Escape');
  const cardKeys = await page.locator('.showCard [data-act^="localPlay:"]').evaluateAll(
    buttons => buttons.map(b => b.dataset.act.split(':')[1]).sort(),
  );
  assert.deepEqual(cardKeys, expected);
  await quiet(0);
  console.log('✓ 关联 ' + expected.length + ' 部作品，逐条匹配编号，未提前加载片段');

  for (const [i, sample] of samples.entries()) {
    const {key, query} = sample;
    assert.deepEqual(await search(sample), i === 0 ? movie : series);
    await quiet(i);
    await page.locator('.levelHero [data-act="localPlay:' + key + '"]').click();
    const video = page.locator('#modal video');
    await video.waitFor();
    assert.equal(await page.locator('video').count(), 1);
    await page.waitForFunction(() => {
      const v = document.querySelector('#modal video');
      return v?.currentTime > 0.15 && v.getVideoPlaybackQuality().totalVideoFrames > 0;
    });
    const info = await video.evaluate(v => {
      return { local: v.currentSrc.startsWith('blob:'), size: clipAudit.active.get(v.currentSrc),
        active: clipAudit.active.size, width: v.videoWidth, height: v.videoHeight, duration: v.duration };
    });
    assert.equal(info.local, true);
    assert.equal(info.active, 1);
    assert.equal(info.size, (await stat(join(root, clipPath(key)))).size);
    assert.ok(info.width > 0 && info.height > 0 && info.height <= 240);
    assert.ok(Math.abs(info.duration - (real ? 8 : 5)) < 0.25);
    await page.keyboard.press('Escape');
    await quiet(i + 1);
    if (i === 0) assert.deepEqual(await downloadList(), beforeExport);
    console.log('✓ ' + query + ' 仅加载对应文件，播放 ' + info.width + '×' + info.height + ' / ' + info.duration.toFixed(1) + ' 秒，关闭释放');
  }
  await click('localClips');
  await click('localDetach');
  await page.keyboard.press('Escape');
  await click('home');
  assert.equal(await page.locator('[data-act^="localPlay:"]').count(), 0);
  await quiet(samples.length);
  console.log('✓ 未上传片段，正片库存和导出范围不变，CSV 与 JSON 一致，解除关联后无残留');
}

let browser, server;
try {
  if (!real) await fixture();
  if (!target) {
    server = createApp();
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
  }
  browser = await chromium.launch({ channel: 'chrome', headless: true, args:['--mute-audio'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, serviceWorkers: 'block' });
  await check(page, target || 'http://127.0.0.1:' + server.address().port + '/');
} finally {
  await browser?.close();
  server?.close();
  server?.closeAllConnections();
  if (!real) await rm(root, {recursive:true, force:true});
}
