// Run against the development server by default, or pass a deployed sample URL.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';

const target = process.env.BASE_URL || process.argv[2];
const server = target ? null : createApp();
const browser = await chromium.launch({channel:'chrome'});
try {
  if (server) {
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
  }
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.goto(target || 'http://127.0.0.1:' + server.address().port + '/', {waitUntil:'domcontentloaded',timeout:60000});
  await page.locator('#main .showCard').first().waitFor({timeout:60000});
  const act = key => page.locator('[data-act="' + key + '"]:visible').first();
  const click = key => act(key).click();
  const query = async text => {
    await click('home');
    await page.locator('#q').fill(text);
    await page.locator('#q').press('Enter');
  };
  const pick = (key, area='#main') => page.locator(area+' [data-pick="'+key+'"]').first();
  const checked = async (el, state='true') => assert.equal(await el.getAttribute('aria-checked'),state);
  const batch = () => page.evaluate(()=>[...st.batch].sort());
  const expectAll = async keys => {
    assert.deepEqual(await batch(),keys);
    await checked(act('selHere'));
  };

  await query('狂飙');
  const show = 'tv_210757', season = show+'_1', bonus = 'V0104';
  const card = pick(season), directory = pick(season,'#side');
  const hits = await page.evaluate(()=>[...resultKeys].sort());
  async function loadSeasonRow() {
    for (let pageNo = 1; pageNo <= 10 && !(await card.count()) && await act('more').count(); pageNo++)
      await click('more');
    assert.ok(await card.count(), '加载后应能找到季资料');
  }
  await card.click();
  await expectAll(hits);
  await checked(directory);
  await checked(pick(show));
  await checked(pick(bonus));
  const exportInfo = await page.evaluate(() => {
    const d = selectedData(resultScope().keys);
    return [d.docs.length + d.files.size, d.uses.filter(u=>u.kind==='花絮').map(u=>[u.id,u.node.key])];
  });
  assert.deepEqual(exportInfo,[290,[[bonus,show]]],'花絮仍归属整剧且仅导出一次');
  await click('kind:花絮');
  await checked(pick(bonus));
  await checked(act('selHere'));
  assert.deepEqual(await batch(),hits);
  await click('mode:C');
  await checked(pick(bonus));
  await pick(bonus).click();
  assert.equal((await batch()).length,hits.length-1,'再次点击应取消花絮而非追加');
  await click('kind:全部');
  await click('mode:A');
  await checked(card,'mixed');
  await checked(directory,'mixed');
  await directory.click();
  await expectAll(hits);
  await card.click();
  assert.deepEqual(await batch(),[]);
  await click('mode:B');
  await click('selHere');
  await expectAll(hits);
  await loadSeasonRow();
  await checked(card);
  await checked(pick(bonus));
  await click('mode:A');
  await checked(card);
  await directory.click();
  assert.deepEqual(await batch(),[]);
  console.log('✓ 单季剧卡片、目录、跨页全选和明细勾选一致，取消花絮后可补选');

  await click('kind:季');
  await card.click();
  assert.deepEqual(await batch(),[season],'仅季分类应只选资料');
  await card.click();
  await click('kind:全部');
  await click('mode:B');
  await loadSeasonRow();
  await card.click();
  assert.deepEqual(await batch(),[season],'平铺勾选单条季资料无需带出其他资源');
  await card.click();
  await click('mode:A');
  await card.click();
  await page.locator('#main [data-act="go:'+season+'"]').first().click();
  await checked(directory);
  assert.equal(await page.evaluate(()=>resultScope().total),212);
  assert.deepEqual(await batch(),hits,'进入季页只缩小本次导出范围，不改变勾选');
  await click('prev');
  await expectAll(hits);
  await card.click();
  await page.locator('#main [data-act="go:'+season+'"]').first().click();
  await directory.click();
  await expectAll(await page.evaluate(()=>[...resultKeys].sort()));
  assert.equal(await page.evaluate(()=>resultScope().total),212,'独立季页不带入剧级文件');
  await query('张颂文');
  if (!await directory.count()) await click('expand:'+show);
  await directory.click();
  const actors = await batch();
  await pick(show,'#side').click();
  assert.deepEqual(await batch(),[]);
  await pick(show,'#side').click();
  assert.deepEqual(await batch(),actors,'只选该剧内匹配演员的项目');
  assert.ok(actors.length && !actors.some(k=>k.includes(bonus)));
  await query('绝命毒师');
  await page.locator('#main [data-act="go:tv_1396"]').first().click();
  await pick('tv_1396_1').click();
  await checked(pick('tv_1396_0'),'false');
  await checked(pick('tv_1396_2'),'false');
  await checked(pick('tv_1396_1'));
  await checked(pick('tv_1396'),'mixed');
  assert.ok((await batch()).every(k=>/^tv_1396_1(_|$)/.test(k.startsWith('[')?JSON.parse(k)[1]:k)));
  assert.deepEqual(errors,[]);
  console.log('✓ 仅季资料、独立季页、演员检索、多季和特别篇均不越范围');
} finally {
  await browser.close();
  server?.close();
}
