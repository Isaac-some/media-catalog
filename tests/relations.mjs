// Exercise the same controls on the local static app or a deployed sample catalog.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';

const target = process.env.BASE_URL || process.argv[2];
const site = target ? null : createApp({api:false});
const browser = await chromium.launch({channel:'chrome'});
try {
  if (site) {
    site.listen(0,'127.0.0.1');
    await once(site,'listening');
  }
  const base = new URL(target || 'http://127.0.0.1:' + site.address().port + '/');
  if (!base.pathname.endsWith('/') && !base.pathname.endsWith('.html')) base.pathname += '/';
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base.href,{waitUntil:'domcontentloaded',timeout:60000});
  await page.locator('#main .showCard').first().waitFor({timeout:60000});

  const bar = page.locator('#queryTerms'), panel = page.locator('#filters');
  const choose = (root,key) => root.locator('select.termRelation[data-relation="'+key+'"]');
  const mode = async (root,key,expected) => {
    const selector = choose(root,key);
    if (!expected) return assert.equal(await selector.count(),0,key+' 应无下拉框');
    assert.equal(await selector.first().inputValue(),expected,key+' 的组合方式');
  };
  const change = async (root,key,value) => {
    await choose(root,key).first().selectOption(value);
    if (root === bar) await page.locator('#commit').click();
    await mode(root,key,value);
  };
  const home = () => page.locator('.brand').click();
  const enter = async query => {
    await page.locator('#q').fill(query);
    await page.locator('#q').press('Enter');
  };
  const open = async () => {
    await page.locator('#main [data-act="filter"]').click();
    if (!await panel.locator('#fxMore').evaluate(el=>el.open))
      await panel.locator('#fxMore summary').click();
  };
  const apply = () => panel.locator('button[type="submit"]').click();
  const scope = () => page.evaluate(()=>{
    const {keys,total,selected} = resultScope();
    return {keys:[...keys],total,selected};
  });
  const row = key => key.startsWith('[') ? JSON.parse(key) : [key,key];
  const check = async (expected,why) => {
    const wanted = new Set(expected), {keys,total,selected} = await scope();
    assert.equal(selected,false);
    assert.equal(keys.length,wanted.size,why+' · 归属数');
    assert.equal(keys.find(k=>!wanted.has(k)),undefined,why+' · 不应出现其他归属');
    assert.equal(total,new Set([...wanted].map(k=>row(k)[0])).size,why+' · 原件去重');
    const shown = await page.locator('#main [data-act="kind:全部"] small').innerText();
    assert.equal(Number(shown.replaceAll(',','')),total,why+' · 导出与分类计数');
  };

  // Expectations use raw work genres and individual episode credits. Neither the
  // query planner nor its own combined result is used as an oracle for AND/OR.
  const all = (await scope()).keys;
  const { genres, staff } = await page.evaluate(()=>({
    genres:Object.fromEntries(works.map(w=>[w.key,w.genres])),
    staff:fxIndex().filter(x=>x.field==='director' && x.kind==='单集导演')
      .map(x=>({name:x.name,text:x.text,owners:[...x.owners]})),
  }));
  const genreKeys = (names,relation) => all.filter(key=>{
    const owner = row(key)[1].split('_').slice(0,2).join('_');
    return names[relation==='all'?'every':'some'](name=>genres[owner].includes(name));
  });
  const group = ['剧情','悬疑'];
  const either = genreKeys(group,'any'), both = genreKeys(group,'all');
  assert.ok(both.length && both.length < either.length && either.length < all.length);
  await enter('题材：剧情 题材：悬疑');
  await mode(bar,'genre','any');
  await check(either,'默认任一题材');
  await change(bar,'genre','all');
  await check(both,'两种题材均有');
  await open();
  await mode(panel,'genre','all');
  await change(panel,'genre','any');
  await apply();
  await mode(bar,'genre','any');
  await check(either,'面板改为任一题材');
  await open();
  await change(panel,'genre','all');
  await apply();
  await mode(bar,'genre','all');
  await check(both,'面板改为全部题材');
  console.log('✓ 题材默认或，两入口互相同步，逐条归属和去重数一致');

  const removeGenre = async name => {
    await bar.locator('.term').filter({hasText:name}).click();
    await mode(bar,'genre',null);
  };
  await removeGenre('悬疑');
  await check(genreKeys(['剧情'],'any'),'移除后只留剧情');
  await enter('题材：悬疑');
  await mode(bar,'genre','any');
  await check(either,'删至一项后再加恢复或');
  await change(bar,'genre','all');
  await removeGenre('悬疑');
  await removeGenre('剧情');
  await check(all,'删除最后一个题材');
  await open();
  const genre = name => panel.locator('[data-fx-field="genre"]').getByRole('button',{name,exact:true});
  for (const name of group) await genre(name).click();
  await mode(panel,'genre','any');
  await change(panel,'genre','all');
  await genre('悬疑').click();
  await mode(panel,'genre',null);
  await genre('悬疑').click();
  await mode(panel,'genre','any');
  await apply();
  await check(either,'筛选面板重新添加恢复默认关系');
  console.log('✓ 删除至一个、全部删除、再次添加均清除上一组关系');

  // Find directors who share some, but not all, episodes so AND cannot be
  // satisfied by unrelated episodes of the same series.
  const available = new Set(either.map(k=>row(k)[1]));
  const choices = staff.filter(a=>a.owners.some(id=>available.has(id)));
  const pair = choices.flatMap(a=>choices.filter(b=>a.name!==b.name &&
    a.owners.some(id=>available.has(id) && b.owners.includes(id)) &&
    a.owners.some(id=>available.has(id) && !b.owners.includes(id))).map(b=>[a,b]))[0];
  assert.ok(pair,'样本需要兼有共同和独立执导的单集');
  const directed = (keys,how) => keys.filter(k=>
    pair[how==='all'?'every':'some'](person=>person.owners.includes(row(k)[1])));
  await open();
  const director = panel.locator('[data-fx-field="director"]');
  for (const person of pair) {
    await director.getByRole('searchbox').fill(person.name);
    await director.locator('.fxMatches').getByText(person.text,{exact:true}).click();
  }
  await mode(panel,'director','any');
  await change(panel,'director','all');
  await mode(panel,'genre','any');
  await apply();
  await mode(bar,'director','all');
  await check(directed(either,'all'),'导演且，题材或');
  await change(bar,'genre','all');
  await mode(bar,'director','all');
  await check(directed(both,'all'),'导演且，题材且');
  await change(bar,'director','any');
  await mode(bar,'genre','all');
  await check(directed(both,'any'),'导演或，题材且');
  await change(bar,'genre','any');
  await check(directed(either,'any'),'导演或，题材或');
  console.log('✓ 导演与题材的关系独立切换，多位导演按同一集核对');

  const people = ['秦昊','林鹏'];
  const union = [];
  for (const person of people) {
    await home();
    await enter('演员：'+person);
    union.push(...(await scope()).keys);
  }
  const assets = (...types) => union.filter(k=>types.includes(row(k)[2]));
  await home();
  await enter('演员：秦昊 演员：林鹏');
  const actor = bar.locator('select.actorRelation').first();
  await actor.selectOption('any');
  await page.locator('#commit').click();
  await enter('海报');
  await check(assets('海报'),'任一演员与海报交集');
  await open();
  await panel.locator('input[name="type"][value="预览片段"]').check();
  await mode(panel,'type',null);
  await apply();
  assert.equal(await actor.inputValue(),'any');
  assert.equal(await bar.locator('[data-field="type"]').count(),2);
  await mode(bar,'type',null);
  assert.equal(await bar.locator('.termFixed').innerText(),'或');
  await check(assets('海报','预览片段'),'任一演员与两种资源交集');
  assert.deepEqual(errors,[]);
  console.log('✓ 演员或与资源分类取交集，资源类型固定或，不提供可切换下拉框');

  const one = async query => {
    await home();
    await enter(query);
    return (await scope()).keys;
  };
  for (const [key, left, right] of [
    ['keyword','关键词：张颂文','关键词：教父'],
    ['role','角色：Gao Qiqiang','角色：Wen Song'],
    ['person','演员：李俊霆','演员：张颂文'],
    ['person','演员：张颂文','演员：教父'],
  ]) {
    const a = await one(left), b = await one(right);
    await one(left + ' ' + right);
    await mode(bar,key,'all');
    await choose(bar,key).first().selectOption('any');
    await page.keyboard.press('Enter');
    await mode(bar,key,'any');
    await check([...a,...b],key+' 的或按各自命中合并');
  }
  const titles = await one('片名：狂飙');
  await enter('片名：没有这部作品');
  await mode(bar,'show',null);
  await check(titles,'固定或中的空条件不影响其他作品');
  const qualityA = await one('清晰度：4K');
  const qualityB = await one('清晰度：1080p');
  assert.ok(qualityA.length && qualityB.length);
  await enter('清晰度：4K');
  await mode(bar,'quality',null);
  await check([...qualityA,...qualityB],'两种清晰度固定或');
  console.log('✓ 关键词、角色、同名演员、无匹配值与多清晰度按独立检索结果合并');
} finally {
  await browser.close();
  site?.close();
  site?.closeAllConnections();
}
