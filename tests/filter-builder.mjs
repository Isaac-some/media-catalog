// Exercise the actual dialog on the demo catalog, including edits across separate visits.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';
import { applyFilters, ensureField, filterRelation, filterRow, lookup, openFilters, selectFilters, toggleValue } from './test-search.mjs';

async function run(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('#main .showCard').first().waitFor({ timeout: 30000 });
  const panel = page.locator('#filters');
  const row = key => filterRow(page, key);
  const tags = key => row(key).locator('[data-precise-remove]');
  const open = () => openFilters(page);
  const reset = () => panel.locator('[data-act=vfReset]').click();
  const drop = key => row(key).locator('[data-drop-row]').click();
  const select = async (key, text, name = text) => {
    const options = await lookup(page, key, text);
    await options.getByText(name, { exact: true }).first().click();
  };
  const total = () => page.evaluate(() => resultScope().total);
  const keys = () => page.evaluate(() => [...resultScope().keys].sort());
  const estimate = async () => Number((await panel.locator('#filterCount strong').innerText()).replaceAll(',', ''));
  const apply = async () => {
    const expected = await estimate();
    await applyFilters(page);
    await panel.waitFor({ state: 'hidden' });
    assert.equal(await total(), expected, '预估数量须与应用后可导出结果一致');
    return expected;
  };
  const all = await total();
  // Three different fields intersect by default. A custom group must survive
  // applying the search and opening the same dialog again.
  const query = page.locator('#q');
  const logic = panel.locator('#logicEntry');
  const checkLogic = async expected => {
    await logic.waitFor({ state: 'visible' });
    const parts = logic.locator('.logicTerm[data-num], select[data-logic-op], .logicBracket');
    assert.deepEqual(await parts.evaluateAll(nodes => nodes.map(el =>
      el.tagName === 'SELECT' ? el.value : el.innerText.replace(/\s+/g, ''))), expected);
    assert.equal(await panel.locator('#logicInput, #logicPreview, .logicEditor input[type=text]').count(), 0);
    assert.doesNotMatch(await logic.innerText(), /[123]/, '关系编辑区只显示标签和连接，不显示编号');
  };
  await query.fill('绝命毒师');
  await query.press('Enter');
  const keywordKeys = new Set(await keys());
  assert.ok(keywordKeys.size > 0);
  await open();
  await select('person', '张颂文');
  await select('show', '狂飙');
  const fields = panel.locator('.filterLine[data-num]');
  assert.deepEqual(await fields.evaluateAll(rows => rows.map(el => [el.dataset.num, el.dataset.key])),
    [['1','keyword'], ['2','person'], ['3','show']]);
  assert.match(await fields.nth(0).innerText(), /关键词[\s\S]*模糊/);
  assert.match(await fields.nth(1).innerText(), /演员[\s\S]*精确/);
  assert.match(await fields.nth(2).innerText(), /片名[\s\S]*精确/);
  assert.doesNotMatch((await fields.allInnerTexts()).join(' '), /[123]/, '条件行不显示编号');
  await checkLogic(['关键词：绝命毒师', 'all', '演员：张颂文', 'all', '片名：狂飙']);
  assert.equal(await apply(), 0, '不同字段默认同时命中');
  const applied = page.locator('#appliedTerms');
  assert.match(await applied.locator('[data-field=keyword]').innerText(), /绝命毒师/);
  assert.deepEqual(await applied.locator('.termBetween').allInnerTexts(), ['且', '且']);
  await open();
  const expression = ['(', '关键词：绝命毒师', 'any', '演员：张颂文', ')', 'all', '片名：狂飙'];
  await logic.locator('select[data-logic-op]').first().selectOption('any');
  await panel.locator('#filterCount strong').waitFor();
  await checkLogic(expression);
  assert.ok(await apply() > 0, '括号内任一项命中后再限定片名，应保留张颂文参演的《狂飙》');
  const grouped = await keys();
  assert.ok(grouped.every(key => !keywordKeys.has(key)), '片名限制应排除绝命毒师');
  const visibleTerms = applied.locator('.term[data-field], .termBetween, .termBracket');
  assert.deepEqual((await visibleTerms.allInnerTexts()).map(text => text.replace(/\s+/g, '')),
    ['(', '关键词：绝命毒师', '或', '演员：张颂文', ')', '且', '片名：狂飙'], '已用条件须直接显示字段、值和组合关系');
  assert.doesNotMatch(await applied.innerText(), /[123]/, '检索结果不再显示条件编号');
  const edit = applied.locator('[data-act=editLogic]');
  assert.equal(await edit.innerText(), '编辑关系');
  await edit.click();
  await checkLogic(expression);
  await panel.locator('[data-act=close]').click();
  await selectFilters(page, '演员：张颂文 片名：狂飙');
  assert.deepEqual(grouped, await keys(), '括号后的片名限制应同时作用于两条分支');
  console.log(url, '✓ 每个值独立成行，模糊词和精确条件默认且，下拉改为或后自动分组，结果与回显一致');
  await page.locator('.brand').click();
  await open();
  const fieldMenu = panel.locator('#addFilter');
  const fieldOption = key => panel.locator('[data-add-field="' + key + '"]');
  await fieldMenu.click();
  await panel.locator('#fieldSearch').fill('演员');
  assert.equal(await fieldOption('year').count(), 0);
  await fieldOption('person').click();
  await select('person', '张颂文');
  await fieldMenu.click();
  assert.equal(await fieldOption('person').getAttribute('aria-pressed'), 'true');
  await fieldOption('person').click();
  assert.equal(await row('person').count(), 2, '演员已有选值时须新增空行');
  await fieldMenu.click();
  await fieldOption('person').click();
  assert.equal(await row('person').count(), 2, '已有空行时应直接定位到空行');
  assert.ok(await row('person').locator('[data-lookup]').evaluate(el => el === document.activeElement));
  assert.equal(await tags('person').innerText(), '张颂文');
  await row('person').last().locator('[data-drop-row]').click();
  assert.equal(await row('person').count(), 1);
  await row('person').locator('[data-select-field]').click();
  await fieldOption('show').click();
  assert.equal(await row('person').count(), 0);
  await select('show', '狂飙');
  const showCount = await estimate();
  assert.ok(showCount > 0 && showCount < all);
  await drop('show');
  assert.equal(await panel.locator('.filterRow').count(), 0);
  assert.equal(await estimate(), all);
  await select('show', '狂飙');
  await panel.locator('[data-act=close]').click();
  assert.equal(await total(), all, '关闭未应用的面板不能修改结果');
  await open();
  assert.equal(await panel.locator('.filterRow').count(), 0);

  await toggleValue(page, 'quality', '4K');
  await panel.locator('#complete').check();
  assert.ok(await estimate() < all);
  await drop('quality');
  assert.equal(await panel.locator('#complete').count(), 0);
  assert.equal(await apply(), all);
  assert.equal(await page.evaluate(() => st.complete), false);

  await open();
  await ensureField(page, 'year');
  const op = panel.locator('#yearOp'), min = panel.locator('#year'), max = panel.locator('#yearMax');
  await op.selectOption('≤');
  await min.fill('2015');
  const early = await apply();
  assert.ok(early > 0 && early < all);
  await open();
  assert.equal(await op.inputValue(), '≤');
  assert.equal(await min.inputValue(), '2015');
  await op.selectOption('区间');
  assert.equal(await min.inputValue(), '');
  assert.equal(await max.inputValue(), '2015');
  assert.equal(await estimate(), early);
  await op.selectOption('≤');
  assert.equal(await min.inputValue(), '2015');
  assert.equal(await apply(), early);

  await open();
  await reset();
  await select('show', '狂飙');
  for (const [key, value, name] of [
    ['role', 'Wen Song'], ['episodeTitle', '玫瑰的名字（一）'], ['tmdb', '1396', '绝命毒师'],
  ]) {
    await select(key, value, name);
    assert.match(await panel.locator('#vfError').innerText(), /片名/);
    assert.deepEqual(await tags('show').allInnerTexts(), ['狂飙'], '不能自动改写或扩大已选片名');
    assert.equal(await tags(key).count(), 0);
    await drop(key);
  }
  assert.equal(await apply(), showCount);

  // Compare with the union of two independent queries, rather than baking in sample totals.
  const singleRole = async name => {
    await open();
    await reset();
    await select('role', name);
    assert.ok(await apply() > 0);
    return keys();
  };
  const wen = await singleRole('Wen Song');
  const gao = await singleRole('Gao Qiqiang');
  await page.setViewportSize({ width: 390, height: 720 });
  await open();
  await select('role', 'Wen Song');
  const mode = filterRelation(page, 'role');
  assert.equal(await mode.current(), 'all');
  assert.equal(await estimate(), 0);
  await mode.set('any');
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), '窄屏面板不能横向溢出');
  await apply();
  assert.deepEqual(await keys(), [...new Set([...wen, ...gao])].sort());
  await open();
  assert.equal(await mode.current(), 'any');
  await tags('role').filter({ hasText: 'Wen Song' }).click();
  assert.deepEqual(await tags('show').allInnerTexts(), ['狂飙'], '删除角色应同步移除其带出的片名');
  await apply();
  assert.deepEqual(await keys(), gao);
  assert.deepEqual(errors, []);
  console.log(url, '✓ 字段编辑与取消、命中预估、版本清理、年份切换、片名冲突、跨次追加角色和窄屏');
  await page.close();
}

const target = process.env.BASE_URL || process.argv[2];
const browser = await chromium.launch({ channel: 'chrome' });
try {
  if (target) await run(browser, target);
  else for (const api of [false, true]) {
    const server = createApp({ api });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try { await run(browser, 'http://127.0.0.1:' + server.address().port + '/'); }
    finally { server.close(); server.closeAllConnections(); }
  }
} finally {
  await browser.close();
}
