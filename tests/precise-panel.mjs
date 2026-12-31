// Test via an external preview URL or exercise both deployment modes in memory.
import { filterRelation, filterRow, lookup } from './test-search.mjs';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {createApp} from '../server/index.mjs';

async function run(browser, url) {
  const page = await browser.newPage({viewport:{width:1280,height:820}});
  const errors = [], suggestions = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', req => { if (req.url().includes('/api/suggest?')) suggestions.push(new URL(req.url()).searchParams); });
  page.setDefaultTimeout(6000);
  await page.goto(url, {waitUntil:'domcontentloaded'});
  await page.locator('#main .showCard').first().waitFor({timeout:30000});
  const api = await page.evaluate(() => window.catalogApi);
  const open = () => page.locator('#main [data-act="filter"]').click();
  const panel = page.locator('#filters');
  const actors = filterRow(page,'person');
  const input = actors.locator('input[data-lookup]');
  const options = page.locator('#preciseOptions [data-index]');
  const actorMode = filterRelation(page, 'person');
  const apply = () => panel.locator('button[type="submit"]').click();
  const reset = () => panel.locator('[data-act=vfReset]').click();
  const add = async (key, text, name = text) => {
    const results = await lookup(page,key,text);
    await results.getByText(name,{exact:true}).first().click();
    const row = filterRow(page,key === 'tmdb' ? 'show' : key);
    assert.equal(await row.locator('input[data-lookup]').inputValue(), '');
    assert.ok((await row.locator('[data-precise-remove]').allTextContents()).some(label => label.includes(name)),
      key+' 选中后应显示 '+name);
  };
  const query = page.locator('#q');
  const total = () => page.evaluate(() => resultScope().total);
  await query.fill('狂飙');
  await query.press('Enter');
  const initial = await total();
  await open();
  await add('person', '张颂文');
  await add('person', '林鹏');
  await actorMode.set('any');
  await apply();
  assert.equal(await query.inputValue(), '狂飙');
  assert.ok((await total()) > 0 && (await total()) < initial);
  await page.locator('#appliedTerms [data-relation=person]').selectOption('all');
  assert.equal(await query.inputValue(), '狂飙');
  assert.equal(await total(), 0);
  await open();
  await reset();
  await apply();
  assert.equal(await query.inputValue(), '狂飙');
  assert.equal(await total(), initial);
  await query.fill('秦昊');
  await query.press('Enter');
  await open();
  await panel.locator('[data-precise-convert][data-field=person]').click();
  assert.equal(await panel.locator('#preciseKeywords').innerText(), '');
  assert.match(await actors.locator('[data-precise-remove]').innerText(), /秦昊/);
  await reset();
  assert.match(await panel.locator('#preciseKeywords').innerText(), /秦昊/);
  await panel.locator('[data-precise-convert][data-field=person]').click();
  await add('person', '林鹏');
  assert.equal(await actorMode.current(), 'all');
  await panel.locator('#sameEpisode').check();
  await actorMode.set('any');
  assert.equal(await panel.locator('#sameEpisode').count(), 0);
  await apply();
  const showNames = () => page.locator('#main .showCard .goShow').evaluateAll(
    rows => rows.map(b => b.dataset.act.slice(3)));
  const any = await showNames();
  assert.equal(any.length, 4, '解除模糊词后，秦昊或林鹏应包含《兵圣》');
  assert.ok((await page.locator('#main').innerText()).includes('兵圣'));
  await open();
  assert.equal(await actorMode.current(),'any');
  await actorMode.set('all');
  await apply();
  assert.equal((await showNames()).length, 3);
  await open();
  await panel.locator('[data-precise-remove]').filter({hasText:'林鹏'}).click();
  assert.equal(await actorMode.current(), null);
  assert.equal(await panel.locator('.filterLine[data-num]').count(), 1);
  assert.equal(await actors.locator('[data-precise-remove]').innerText(), '秦昊');
  assert.ok(await panel.locator('.logicEditor').isHidden(), '只有一个条件时隐藏关系编辑区');
  await reset();
  assert.equal(await panel.locator('.filterRow').count(), 0);
  await lookup(page,'person','张');
  await page.locator('#preciseMore').waitFor();
  assert.equal(await options.count(), 10);
  await page.locator('#preciseMore').click();
  await options.nth(19).waitFor();
  assert.equal(await options.count(), 20);
  assert.equal(suggestions.some(p => p.get('q') === '张' && p.get('offset') === '10'), api);
  await input.fill('未选中的条件');
  await apply();
  assert.match(await panel.locator('#vfError').innerText(), /候选/);
  await input.press('Escape');
  await input.fill('张颂文');
  await options.first().waitFor();
  await input.press('Enter');
  await panel.locator('#guest').check();
  await add('show','唐人街探案');
  await apply();
  assert.deepEqual(await page.evaluate(() => st.actorNames), ['张颂文']);
  assert.equal(await page.evaluate(() => st.zGroup), 'guest');
  await open();
  await reset();
  await add('tmdb','210757','狂飙');
  await add('season', '1', '第1季');
  await add('episode', '1', '第1集');
  await apply();
  assert.equal(await page.evaluate(() => st.node?.key),'tv_210757_1_1');
  assert.equal(await page.evaluate(() => resultScope().total), 6);
  await open();
  await reset();
  await add('file', 'T0117');
  await apply();
  assert.equal(await page.evaluate(() => resultScope().total), 1);
  await open();
  await reset();
  await page.setViewportSize({width:390,height:720});
  await add('role', 'Gao Qiqiang');
  await add('role', 'Wen Song');
  await filterRelation(page, 'role').set('any');
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await apply();
  assert.ok(await page.evaluate(() => st.roleAny));
  assert.deepEqual(errors, []);
  console.log(url, '✓ 模糊词转演员、同剧与并集、条件分页、客串、片名、季集定位、编号和角色筛选');
  await page.close();
}

const target = process.env.BASE_URL || process.argv[2];
const browser = await chromium.launch({channel:'chrome'});
try {
  if (target) await run(browser, target);
  else for (const api of [false,true]) {
    const server = createApp({api});
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    try { await run(browser, 'http://127.0.0.1:' + server.address().port + '/'); }
    finally { server.close(); server.closeAllConnections(); }
  }
} finally {
  await browser.close();
}
