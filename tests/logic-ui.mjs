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
  const entry = loc('#filters #logicEntry');
  const firstOp = entry.locator('select[data-logic-op]').first();
  const group = loc('#filters #logicGroup');
  const pick = index => loc('#filters [data-pick="'+index+'"]').click();
  const join = mode => loc('#filters [data-join="'+mode+'"]');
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
  const checkEditor = async expected => {
    await loc('#filterCount strong').waitFor();
    await entry.waitFor({state:'visible'});
    const tokens = entry.locator('.logicTerm[data-num], select[data-logic-op], .logicBracket');
    assert.deepEqual(await tokens.evaluateAll(elements=>elements.map(el=>el.tagName==='SELECT'
      ? {all:'且',any:'或'}[el.value] : el.innerText.replace(/\s+/g,''))),expected);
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
  const person = '演员：张颂文', title = '片名：绝命毒师', resource = '资源类型：海报';
  const defaults = [person,'且',title,'且',resource];
  const reversed = ['(',title,'或',person,')','且',resource];
  const mixedTerms = [person,'或','(',title,'且',resource,')'];
  const postersOnly = ['(',person,'或',title,')','且',resource];
  await open();
  assert.deepEqual(await loc('.filterLine').evaluateAll(rows=>rows.map(r=>r.dataset.key)),['person','show','type']);
  await checkEditor(defaults);
  await group.click();
  assert.ok(await join('all').isDisabled() && await join('any').isDisabled());
  await pick(1);
  assert.ok(await join('all').isDisabled() && await join('any').isDisabled(),'至少选中两项才能分组');
  await loc('#logicCancel').click();
  await checkEditor(defaults);
  assert.deepEqual(await keys(),[],'取消分组不会改变已应用的检索结果');
  // The first chip now refers to row 2. Removing it must leave rows 1 and 3.
  await group.click();
  await pick(1);
  await pick(0);
  await join('any').click();
  await checkEditor(reversed);
  await apply(onlyPosters);
  await checkTerms(reversed);
  const firstChip = applied.locator('.term[data-field]').first();
  assert.equal(await firstChip.getAttribute('data-field'),'show');
  await firstChip.click();
  await checkTerms([person,'且',resource]);
  const actorPosters = [...actor].filter(k=>poster.has(k)).sort();
  assert.deepEqual(await keys(),actorPosters,'移除换序后的片名应保留演员与海报的交集');
  await selectFilters(page,threeTerms);
  await open();
  await group.click();
  await pick(1);
  await pick(2);
  await join('all').click();
  await firstOp.selectOption('any');
  await checkEditor(mixedTerms);
  const mixed = await apply(includeAllActor);
  await checkTerms(mixedTerms);
  await open();
  await checkEditor(mixedTerms);
  await loc('#logicReset').click();
  await checkEditor(defaults);
  await firstOp.selectOption('any');
  await checkEditor(postersOnly);
  await group.click();
  await loc('#filters [data-split="0"]').click();
  await checkEditor(defaults);
  await firstOp.selectOption('any');
  await checkEditor(postersOnly);
  const total = await apply(onlyPosters);
  await checkTerms(postersOnly);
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
  await checkEditor(postersOnly);
  await loc('.filterLine[data-num="2"] [data-drop-row]').click();
  await checkEditor([person,'且',resource]);
  assert.ok(await group.isHidden(),'只有两个条件时直接切换连接关系');
  await firstOp.selectOption('any');
  await checkEditor([person,'或',resource]);
  await firstOp.selectOption('all');
  await checkEditor([person,'且',resource]);
  await apply(actorPosters);
  await checkTerms([person,'且',resource]);
  await open();
  await firstOp.selectOption('any');
  await loc('.filterLine[data-num="2"] .filterTag').click();
  assert.ok(await loc('#filters .logicEditor').isHidden(),'只剩一个条件时隐藏关系编辑区');
  assert.equal(await loc('.filterLine').count(),1);
  assert.equal(await loc('.filterLine').getAttribute('data-key'),'person');
  await loc('#filters [data-act=close]').click();

  // Converting the first chip must not take the actor already in the second row.
  await selectFilters(page,'关键词：张颂文 演员：张译 资源类型：海报');
  await open();
  await firstOp.selectOption('any');
  await loc('[data-precise-convert][data-field=person]').first().click();
  await checkEditor(['(',person,'或','演员：张译',')','且',resource]);
  await applyFilters(page);
  await open();
  await checkEditor(['(',person,'或','演员：张译',')','且',resource]);
  await loc('#filters [data-act=close]').click();

  // The group is intentional even before the outer relation changes.
  await selectFilters(page,threeTerms);
  await open();
  await group.click();
  await pick(0);
  await pick(2);
  await join('all').click();
  const bracketed = ['(',person,'且',resource,')','且',title];
  await checkEditor(bracketed);
  await applyFilters(page);
  await checkTerms(bracketed);
  await open();
  await checkEditor(bracketed);
  await entry.locator('select').last().selectOption('any');
  await checkEditor(['(',person,'且',resource,')','或',title]);
  await apply([...new Set([...actorPosters,...show])].sort());
  assert.deepEqual(errors,[]);
  console.log('✓ 标签下拉、分组与拆组、取消、恢复默认、换序删除与回显。混合结果',mixed,'条，限定海报后选中和导出',total,'张');
} finally {
  if (site) {site.close();site.closeAllConnections();}
  await browser.close();
}
