// Use real single-condition result sets to check parentheses, counts, and exports.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';
import { openFilters, applyFilters, selectFilters } from './test-search.mjs';

const target = process.env.BASE_URL || process.argv[2];
const site = target ? null : createApp({api:false});
const browser = await chromium.launch({channel:'chrome'});
try {
  if (site) {
    site.listen(0,'127.0.0.1');
    await once(site,'listening');
  }
  const page = await browser.newPage({viewport:{width:1366,height:900}});
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(target || 'http://127.0.0.1:'+site.address().port+'/',{timeout:60000,waitUntil:'domcontentloaded'});
  const loc = q => page.locator(q);
  await loc('#main .showCard').first().waitFor({timeout:60000});
  const formula = loc('#logicInput');
  const keys = () => page.evaluate(()=>[...resultScope().keys].sort());
  const direct = async q => {
    await selectFilters(page,q);
    return new Set(await keys());
  };
  const actor = await direct('演员：张颂文'), show = await direct('片名：绝命毒师'), poster = await direct('资源类型：海报');
  const union = [...new Set([...actor,...show])];
  const onlyPosters = union.filter(x=>poster.has(x)).sort();
  const includeAllActor = union.filter(x=>actor.has(x)||poster.has(x)).sort();
  assert.ok(onlyPosters.length && onlyPosters.length < includeAllActor.length);
  const threeTerms = '演员：张颂文 片名：绝命毒师 资源类型：海报';
  await selectFilters(page,threeTerms);
  const open = () => openFilters(page);
  const preview = loc('#filters #logicPreview');
  const checkPreview = async text => {
    await loc('#filterCount strong').waitFor();
    assert.ok(await preview.isVisible());
    assert.equal((await preview.innerText()).replace(/\s+/g,''),text);
  };
  const applied = loc('#appliedTerms');
  const checkTerms = async parts => {
    const chips = applied.locator('.term[data-field], .termBetween, .termBracket');
    assert.deepEqual((await chips.allInnerTexts()).map(t=>t.replace(/\s+/g,'')),parts);
  };
  const apply = async expected => {
    const estimate = Number((await loc('#filterCount strong').innerText()).replaceAll(',',''));
    await applyFilters(page);
    await loc('#filters').waitFor({state:'hidden'});
    assert.deepEqual(await keys(),expected);
    assert.equal(await page.evaluate(()=>resultScope().total),estimate);
    return estimate;
  };
  await open();
  assert.deepEqual(await loc('.filterLine').evaluateAll(rows=>rows.map(r=>r.dataset.key)),['person','show','type']);
  assert.equal(await formula.inputValue(),'1 且 2 且 3');
  await checkPreview('演员：张颂文且片名：绝命毒师且资源类型：海报');
  for (const [input,reason] of [['1 且 (2 或 3',/右括号/],['1 或 3',/遗漏/],['1 或 2 或 4',/没有编号/]]) {
    await formula.fill(input);
    await preview.waitFor({state:'hidden'});
    assert.ok(await preview.isHidden(),'条件关系不合法时须隐藏旧预览');
    await applyFilters(page);
    assert.ok(await formula.isVisible());
    assert.match(await loc('#vfError').innerText(),reason);
    assert.deepEqual(await keys(),[]);
  }
  // The first chip now refers to row 2. Removing it must leave rows 1 and 3.
  await formula.fill('(2 或 1) 且 3');
  await checkPreview('(片名：绝命毒师或演员：张颂文)且资源类型：海报');
  await apply(onlyPosters);
  await checkTerms(['(','片名：绝命毒师','或','演员：张颂文',')','且','资源类型：海报']);
  const firstChip = applied.locator('.term[data-field]').first();
  assert.equal(await firstChip.getAttribute('data-field'),'show');
  await firstChip.click();
  await checkTerms(['演员：张颂文','且','资源类型：海报']);
  const actorPosters = [...actor].filter(k=>poster.has(k)).sort();
  assert.deepEqual(await keys(),actorPosters,'移除换序后的片名应保留演员与海报的交集');
  await selectFilters(page,threeTerms);
  await open();
  await formula.fill('1 OR 2 AND 3');
  await checkPreview('演员：张颂文或(片名：绝命毒师且资源类型：海报)');
  const mixed = await apply(includeAllActor);
  await checkTerms(['演员：张颂文','或','(','片名：绝命毒师','且','资源类型：海报',')']);
  await open();
  assert.equal(await formula.inputValue(),'1 或 (2 且 3)');
  await loc('#logicReset').click();
  assert.equal(await formula.inputValue(),'1 且 2 且 3');
  await formula.fill('');
  for (const token of ['(','1','或','2',')','且','3']) await loc('[data-insert="'+token+'"]').click();
  assert.equal(await formula.inputValue(),'(1 或 2) 且 3');
  const total = await apply(onlyPosters);
  await loc('#main [data-act="selHere"]').first().click();
  assert.deepEqual(await keys(),onlyPosters);
  assert.equal(await page.evaluate(()=>resultScope().selected),true);
  const act = name => loc('[data-act="'+name+'"]').first().click();
  await act('export');
  await act('fldOpen');
  for (const f of ['原件编号','用途']) await loc('[data-fld="'+f+'"]').first().check();
  await act('fldSave');
  const [download] = await Promise.all([page.waitForEvent('download'),act('expCsv')]);
  const [, ...csv] = (await readFile(await download.path(),'utf8')).trimEnd().split(/\r?\n/);
  const ids = new Set(onlyPosters.map(k=>JSON.parse(k)[0]));
  assert.equal(ids.size,total);
  assert.deepEqual(new Set(csv.map(row=>JSON.parse('['+row+']')[0])),ids);
  assert.ok(csv.every(row=>row.includes('海报')));
  await loc('#modal [data-act=close]').click();
  await open();
  await loc('.filterLine[data-num="2"] [data-drop-row]').click();
  assert.equal(await formula.inputValue(),'1 且 2');
  await loc('[data-insert="或"]').click();
  assert.equal(await formula.inputValue(),'1 或 2');
  await loc('[data-insert="且"]').click();
  assert.equal(await formula.inputValue(),'1 且 2');
  await checkPreview('演员：张颂文且资源类型：海报');
  await apply(actorPosters);
  await checkTerms(['演员：张颂文','且','资源类型：海报']);
  await open();
  await formula.fill('1 或 2');
  await loc('.filterLine[data-num="2"] .filterTag').click();
  assert.equal(await formula.inputValue(),'1');
  assert.equal(await loc('.filterLine').count(),1);
  assert.deepEqual(errors,[]);
  console.log('✓ 跨字段优先级、括号、非法编号、恢复默认、点按输入和删行重排。混合结果',mixed,'条，限定海报后选中和导出',total,'张');
} finally {
  if (site) {site.close();site.closeAllConnections();}
  await browser.close();
}
