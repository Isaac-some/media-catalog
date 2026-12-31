// Exercise the form, then compare its hits and exports to independent source-file filters.
import { ensureField, filterRow, lookup } from './test-search.mjs';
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
  page.on('pageerror', e=>errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.goto(target || 'http://127.0.0.1:' + server.address().port + '/', {waitUntil:'domcontentloaded',timeout:60000});
  await page.locator('#main .showCard').first().waitFor({timeout:60000});
  const field = id => page.locator('#filters #'+id);
  const fill = (id,n) => field(id).fill(String(n));
  const open = () => page.locator('[data-act="filter"]:visible').first().click();
  const reset = () => page.locator('#filters [data-act="vfReset"]').click();
  const apply = () => page.locator('#filters button[type=submit]').click();
  const source = await page.evaluate(()=>[...DATA.files,...CLIP_INFO]
    .filter(u=>!u.demo || u.sampleSpec).map(({id,w,h})=>({id,w,h})));
  const hits = () => page.evaluate(()=>shownHits.map(x=>x.id).sort());
  const original = await hits();
  const matches = async predicate => {
    const ids = [...new Set(source.filter(predicate).map(u=>u.id))].sort();
    assert.ok(ids.length>0);
    assert.deepEqual(await hits(),ids,'尺寸条件须同时落在同一份文件上');
    assert.deepEqual(await page.evaluate(()=>[...selectedData(resultScope().keys).files.keys()].sort()),ids);
  };
  const invalid = async pattern => {
    const before = await hits();
    await apply();
    assert.match(await field('vfError').innerText(),pattern);
    assert.deepEqual(await hits(),before,'无效区间不改变原结果');
  };

  await open();
  await ensureField(page,'width');
  await ensureField(page,'height');
  for (const [fieldName,value] of Object.entries({width:1280,widthMax:1920,height:720,heightMax:1080}))
    await fill(fieldName,value);
  await apply();
  await matches(({w,h})=>w>=1280 && w<=1920 && h>=720 && h<=1080);
  await open();
  for (const [id,value] of Object.entries({width:1280,widthMax:1920,height:720,heightMax:1080}))
    assert.equal(await field(id).inputValue(),String(value),id+' 重开后保留数值');
  await fill('width',1921);
  await invalid(/宽度.*最小值不能大于最大值/);
  await fill('width',1920);
  await fill('height',0);
  await invalid(/高度.*整数/);
  await fill('height',1080);
  await apply();
  await matches(({w,h})=>w===1920 && h===1080);
  await open();
  await fill('width','');
  await fill('heightMax','');
  await apply();
  await matches(({w,h})=>w>0 && w<=1920 && h>=1080);
  await open();
  await field('op').selectOption('>');
  await fill('width',1920);
  await field('hOp').selectOption('<');
  await fill('height',2160);
  await apply();
  await matches(({w,h})=>w>1920 && h>0 && h<2160);
  await open();
  assert.equal(await field('op').inputValue(),'>');
  assert.equal(await field('hOp').inputValue(),'<');
  await reset();
  assert.equal(await page.locator('#filters .filterRow').count(),0);
  await apply();
  assert.deepEqual(await hits(),original);
  console.log('✓ 原件尺寸上下界、等值、单边、严格比较、重置和导出范围');

  await open();
  const year = page.locator('[data-fx-range="year"]');
  await ensureField(page,'year');
  await year.first().fill('2023');
  await year.last().fill('2022');
  await invalid(/年份.*最小值不能大于最大值/);
  await year.first().fill('2021.5');
  await invalid(/年份.*整数/);
  await year.first().fill('2022');
  await year.last().fill('2023');
  await apply();
  // Shared images can also belong to works outside this range. Only matched uses count.
  const years = await page.evaluate(()=>[...new Set(shownHits.flatMap(x=>
    (x.isNode ? [x] : shownUses(x).map(use=>use.node)).map(n=>n.show.date.slice(0,4))))].sort());
  assert.deepEqual(years,['2022','2023']);
  await open();
  assert.deepEqual(await year.evaluateAll(inputs=>inputs.map(el=>el.value)), ['2022','2023']);
  for (const key of ['rating','runtime','episodes']) {
    await ensureField(page,key);
    const input = page.locator('[data-fx-range="'+key+'"]');
    await input.first().fill('8');
    await input.last().fill('7');
    await invalid(/最小值不能大于最大值/);
    await input.first().fill('');
    await input.last().fill('');
  }
  console.log('✓ 年份全闭区间、评分、片长和总集数共用边界校验');
  await reset();
  const add = async (key, term, label = term) => {
    const options = await lookup(page,key,term);
    await options.getByText(label,{exact:true}).first().click();
  };
  await add('person','张颂文');
  await add('show','狂飙');
  await add('season','1','第1季');
  await add('episode','1','第1集');
  for (const key of ['width','height','year']) await ensureField(page,key);
  await fill('width',3840);
  await fill('widthMax',4000);
  await fill('heightMax',2160);
  await year.first().fill('2023');
  await year.last().fill('2023');
  await apply();
  assert.deepEqual(await hits(),['T0117','T0118','V0001']);
  await open();
  for (const [key,text] of Object.entries({person:'张颂文',show:'狂飙',season:'第1季',episode:'第1集'})) {
    const chip = filterRow(page,key).locator('[data-precise-remove]');
    assert.ok((await chip.innerText()).includes(text),key+' 重开后须保留 '+text);
  }
  assert.equal(await field('widthMax').inputValue(),'4000');
  await year.first().fill('2022');
  await year.last().fill('2022');
  await apply();
  assert.deepEqual(await hits(),[],'年份不符时，不能回退到片名或整集结果');
  assert.deepEqual(errors,[]);
  console.log('✓ 演员、片名、季集与年份、尺寸合并生效，重开回显，矛盾时无命中');
} finally {
  await browser.close();
  server?.close();
}
