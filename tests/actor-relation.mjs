// BASE_URL can target the same sample catalog hosted under a subdirectory.
// Derive expected groups and export rows from independent single-actor searches.
import { addType, applyFilters, openFilters, selectFilters } from './test-search.mjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';

const target = process.env.BASE_URL || process.argv[2];
const site = target ? null : createApp({api:false});
const browser = await chromium.launch({channel:'chrome'});
try {
  if (site) {
    site.listen(0, '127.0.0.1');
    await once(site, 'listening');
  }
  const base = new URL(target || 'http://127.0.0.1:' + site.address().port + '/');
  if (!base.pathname.endsWith('/') && !base.pathname.endsWith('.html')) base.pathname += '/';
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base.href,{waitUntil:'domcontentloaded',timeout:60000});
  await page.locator('#main .showCard').first().waitFor({timeout:60000});

  const relation = page.locator('#appliedTerms select.actorRelation');
  const actors = page.locator('#appliedTerms [data-field="person"]');
  const same = page.locator('#appliedTerms [data-field="sameEpisode"]');
  const toggleSame = page.locator('#main [data-act="verSame"]');
  const home = () => page.locator('.brand').click();
  const enter = text => selectFilters(page,text,true);
  const onlyGuests = async () => {
    await openFilters(page);
    await page.locator('#guest').check();
    await applyFilters(page);
  };
  const addActors = async names => {
    await openFilters(page);
    await page.locator('#preciseField').selectOption('person');
    for (const name of names) {
      await page.locator('#preciseInput').fill(name);
      await page.locator('#preciseOptions [data-field="person"]').getByText(name,{exact:true}).first().click();
    }
    await applyFilters(page);
  };
  const start = async names => {
    await home();
    await addActors(names);
    assert.equal(await actors.count(),names.length);
  };
  const mode = async value => {
    const values = await relation.evaluateAll(selects => selects.map(s=>s.value));
    if (!value) return assert.deepEqual(values,[],'单演员和 CSV 不应出现演员关系');
    assert.ok(values.length && values.every(v=>v===value),'所有演员关系应为 '+value);
  };
  const change = async value => {
    await relation.first().selectOption(value);
    await mode(value);
  };
  const sorted = items => [...new Set(items)].sort();
  // Multi-use originals retain distinct ownership rows but count only once in totals.
  const row = key => key.startsWith('[') ? JSON.parse(key) : [key,key];
  const owner = key => row(key)[1].split('_').slice(0,2).join('_');
  const works = keys => sorted(keys.map(owner));
  const scope = () => page.evaluate(() => {
    const {keys, total, selected} = resultScope();
    return {keys:[...keys].sort(),total,selected};
  });
  const check = async expected => {
    const {keys,total,selected} = await scope();
    assert.equal(selected,false);
    assert.deepEqual(keys,sorted(expected),'导出必须保留且只保留命中记录及其归属');
    assert.equal(total,sorted(keys.map(k=>row(k)[0])).length,'共享原件只统计一次');
    const count = await page.locator('#main [data-act="kind:全部"] small').innerText();
    assert.equal(Number(count.replaceAll(',','')),total,'界面与导出清单总数一致');
  };
  const filmography = async (expected,names=[]) => {
    const count = new RegExp('名单关联\\s*'+expected.length+'\\s*部');
    assert.match(await page.locator('#main .zTop').innerText(),count);
    await page.locator('#main [data-act="filmography"]').click();
    const modal = page.locator('#modal[open]');
    assert.match(await modal.locator('.filmIntro').innerText(),count);
    const rows = await modal.locator('.filmRow').evaluateAll(items=>items.map(item=>({
      id:item.querySelector('.filmWork').dataset.act.slice(5),text:item.innerText,
    })));
    assert.deepEqual(rows.map(r=>r.id).sort(),expected,'本次片单按作品去重，含仅第二或第三位演员参演的作品');
    for (const {id,text} of rows) for (const name of names)
      assert.equal(text.includes(name),works(singles.get(name)).includes(id),id+' 的实际参演者 '+name);
    await page.keyboard.press('Escape');
  };

  const singles = new Map();
  const pair = ['张颂文','张译'], others = ['秦昊','林鹏'];
  for (const name of [...pair,...others]) {
    await start([name]);
    await mode(null);
    const {keys} = await scope();
    assert.ok(keys.length,name);
    await check(keys);
    await filmography(works(keys));
    singles.set(name,keys);
  }
  const union = names => sorted(names.flatMap(n=>singles.get(n)));
  const common = names => works(singles.get(names[0])).filter(w =>
    names.every(n=>works(singles.get(n)).includes(w)));
  const checkCommon = async names => {
    await mode('all');
    const ids = common(names);
    assert.deepEqual(works((await scope()).keys),ids,'且只查共同参演作品');
    await check(singles.get(names[0]).filter(k=>ids.includes(owner(k))));
    await filmography(ids);
  };
  const checkAny = async names => {
    await mode('any');
    const keys = union(names);
    await check(keys);
    await filmography(works(keys),names);
  };
  assert.ok(works(union(others)).length > common(others).length,'样本须含独立参演的作品');
  console.log('✓ 单演员关联作品、片单与导出范围一致');

  for (const names of [pair,others]) {
    await start(names);
    await checkCommon(names);
    await change('any');
    await checkAny(names);
    await addType(page,'海报');
    await mode('any');
    await check(union(names).filter(k=>row(k)[2]==='海报'));
    await page.locator('#appliedTerms [data-field="type"]').click();
    await checkAny(names);
    await change('all');
    await checkCommon(names);
  }
  console.log('✓ 两人默认共同参演，切换或后按单人并集去重，追加及移除海报保持关系');

  await change('any');
  await actors.filter({hasText:'秦昊'}).click();
  await mode(null);
  await check(singles.get('林鹏'));
  await addActors(['秦昊']);
  await checkCommon(['林鹏','秦昊']);

  const three = ['张颂文','秦昊','林鹏'];
  await start(three);
  await checkCommon(three);
  await change('any');
  await checkAny(three);
  await change('all');
  await checkCommon(three);
  console.log('✓ 删至一人后重新追加恢复默认且，三人可统一切换');

  await start(pair);
  await toggleSame.click();
  await mode('all');
  assert.equal(await same.count(),1);
  assert.equal((await scope()).total,201,'两人同集只包含《狂飙》39 集的资料和素材');
  if (await relation.first().isDisabled()) await toggleSame.click();
  await change('any');
  assert.equal(await same.count(),0,'或不能同时保留同集限制');
  await checkAny(pair);
  if (await toggleSame.isVisible() && await toggleSame.isEnabled()) {
    await toggleSame.click();
    await mode('all');
    assert.equal(await same.count(),1);
  }
  console.log('✓ 仅看同集与任一演员互斥');

  const guest = page.locator('#appliedTerms [data-field="guest"]');
  await start(['王宏']);
  await onlyGuests();
  const wangGuest = (await scope()).keys;
  assert.ok(wangGuest.length, '《狂飙》须有王宏的客串记录');
  await start(['张颂文','王宏']);
  await change('any');
  await onlyGuests();
  assert.equal(await guest.count(),1);
  // 《狂飙》中高启强由张颂文饰演，王宏客串李青。两人的身份和角色不能拼接。
  await enter('角色：Gao Qiqiang');
  const role = page.locator('#appliedTerms [data-field="role"]');
  assert.equal(await role.count(),1);
  await mode('any');
  await check([]);
  await filmography([]);
  await role.click();
  await enter('角色：Li Qing');
  await check(wangGuest);
  await filmography(works(wangGuest));
  await role.click();
  console.log('✓ 任一演员加客串和角色，必须由同一位客串演员满足');

  await actors.filter({hasText:'张颂文'}).click();
  await mode(null);
  assert.equal(await guest.count(),1,'任一演员移除第一人后，剩余演员仍按客串检索');
  await check(wangGuest);
  await filmography(works(wangGuest));
  console.log('✓ 移除任一演员中的第一人保留客串限制');

  // 《唐人街探案》高叶客串 1–4 集，张颂文客串 5–8 集，来牧宽执导 9–12 集。
  await start(['张颂文','高叶']);
  await change('any');
  await onlyGuests();
  assert.ok((await scope()).total > 0);
  await openFilters(page);
  if (!await page.locator('#fxMore').evaluate(el=>el.open))
    await page.locator('#fxMore summary').click();
  const director = page.locator('#filters [data-fx-field="director"]');
  await director.getByRole('searchbox').fill('来牧宽');
  await director.locator('.fxMatches').getByText('单集导演 · 来牧宽',{exact:true}).click();
  await applyFilters(page);
  await mode('any');
  assert.equal(await page.locator('#appliedTerms [data-field^="fx_director_"]').count(),1);
  await check([]);
  await filmography([]);
  console.log('✓ 单集导演与任一客串演员必须在同一集匹配，片单同步排除');

  // 《绝命毒师》二人仅第 4 季第 1 集同集，首位演员的客串记录在第 2、3 季。
  await start(['鲍勃·奥登科克','John Lawlor']);
  await onlyGuests();
  assert.ok((await scope()).total > 0);
  await toggleSame.click();
  assert.equal(await same.count(),1);
  assert.equal(await guest.count(),1);
  await check([]);
  await filmography([]);
  console.log('✓ 同集和客串条件不跨集拼接，命中与片单一致');

  await home();
  await page.locator('#csvSearch').click();
  await page.locator('#csvFile').setInputFiles({
    name:'演员.csv',mimeType:'text/csv',buffer:Buffer.from(['演员',...three].join('\n')),
  });
  await page.locator('#csvApply').click();
  assert.equal(await page.locator('#appliedTerms [data-field="csv"]').count(),1);
  await mode(null);
  await check(union(three));
  assert.deepEqual(errors,[]);
  console.log('✓ CSV 演员列仍按任一姓名检索，不附加演员关系');
} finally {
  await browser.close();
  site?.close();
  site?.closeAllConnections();
}
