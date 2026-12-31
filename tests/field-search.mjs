// Exercise the static UI with one phrase appearing in four unrelated fields.
// Only the intercepted catalog response changes. All stored IDs and files stay intact.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';

const site = createApp({api:false});
const browser = await chromium.launch({channel:'chrome'});
try {
  site.listen(0, '127.0.0.1');
  await once(site, 'listening');
  const base = 'http://127.0.0.1:' + site.address().port + '/';
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const actor = '张颂文', title = '张颂文访谈录';
  const matches = {show:title,role:'窃听风云',episodeTitle:'绝命毒师'};
  const otherWorks = Object.values(matches);
  await page.route('**/*', async route => {
    const url = route.request().url();
    if (!url.startsWith(base)) {
      errors.push('Unexpected external request');
      return route.abort();
    }
    if (!new URL(url).pathname.endsWith('/data/catalog.json')) return route.continue();
    const response = await route.fetch();
    const data = await response.json();
    const node = key => data.nodes.find(n=>n.key===key);
    node('movie_16657').name = title;
    node('movie_24889').actors[0].role = '见习督察张颂文';
    node('tv_1396_1_1').name = '探寻张颂文';
    return route.fulfill({response,json:data});
  });

  await page.goto(base);
  await page.locator('#main .showCard').first().waitFor({timeout:30000});
  const input = page.locator('#q');
  const submit = page.locator('#commit');
  const chip = field => page.locator('#queryTerms [data-field="'+field+'"]');
  const option = field => page.locator('#inlineOptions [data-field="'+field+'"]');
  const count = kind => page.locator('#main [data-act="kind:'+kind+'"] small').innerText();
  const works = async () => {
    const names = await page.locator('#side .navScroll > .seasonRow > .treeRow > span').allTextContents();
    assert.equal(names.length, new Set(names).size, '同一作品只在目录出现一次');
    return names.sort();
  };
  const begin = async word => {
    await page.locator('.brand').click();
    await input.fill(word);
  };
  const posters = async () => {
    await input.fill('海报');
    await option('type').filter({hasText:'海报'}).first().click();
    await submit.click();
    assert.match(await chip('type').innerText(),/海报/);
    assert.equal(await count('全部'),await count('海报'));
  };

  await begin(actor);
  for (const field of ['person','show','role','episodeTitle'])
    assert.ok(await option(field).filter({hasText:actor}).count(),field+' 候选缺失');
  await option('person').filter({hasText:actor}).first().click();
  await submit.click();
  assert.equal(await chip('person').textContent(),'演员：张颂文');
  assert.equal(await chip('keyword').count(),0);
  const actorWorks = await works();
  assert.ok(actorWorks.includes('狂飙'), '演员名单应包含《狂飙》');
  for (const name of otherWorks) assert.ok(!actorWorks.includes(name),'演员条件混入 '+name);
  const actorTotal = await count('全部');
  const actorPosters = await count('海报');
  await begin('演员：'+actor);
  await input.press('Enter');
  assert.match(await chip('person').innerText(),/张颂文/);
  assert.deepEqual(await works(),actorWorks);
  assert.equal(await count('全部'),actorTotal);
  await posters();
  assert.equal(await count('全部'),actorPosters);
  assert.deepEqual(await works(),actorWorks);
  console.log('✓ 选择演员和输入「演员：张颂文」范围相同，追加海报不混入同名片名、角色或集名');

  for (const [field,work] of Object.entries(matches)) {
    await begin(actor);
    await option(field).filter({hasText:actor}).click();
    await submit.click();
    if (field === 'show') assert.ok((await chip('show').innerText()).includes(title));
    assert.equal(await chip('person').count(),0);
    assert.equal(await chip('keyword').count(),0);
    assert.deepEqual(await works(),[work],field+' 只应定位到对应作品');
  }
  console.log('✓ 选择片名、角色、集名候选分别定位到不同作品');
  await begin('片名：'+title);
  await input.press('Enter');
  assert.deepEqual(await works(),[title], '手动指定片名应匹配到 1 部作品');
  assert.ok((await chip('show').innerText()).includes(title));
  console.log('✓ 选择片名和直接输入片名条件只返回指定作品');

  await begin('演员：教父');
  await input.press('Enter');
  assert.deepEqual(await works(),[], '未找到演员时不能回退到同名电影');
  assert.equal(await count('全部'),'0');
  assert.equal(await page.locator('#main .showCard').count(),0);
  console.log('✓ 演员条件没有对应演员时返回 0 条，不回退到电影《教父》');

  for (const [query, amount] of [
    ['演员:张颂文＋片名：狂飙＋资源类型：海报','19'],
    ['演员：张颂文 海报',actorPosters],
    ['演员：张颂文 客串','22'],
    ['张颂文 高叶 同集','201'],
    ['演员：张颂文 演员：高叶 同集','201'],
    ['片名：狂飙 资源类型：集','39'],
    ['片名：教父 资源类型：电影','1'],
  ]) {
    await begin(query);
    await input.press('Enter');
    assert.equal(await count('全部'),amount,query);
  }
  await begin(actor);
  await input.press('Tab');
  await submit.click();
  assert.equal(await chip('person').textContent(),'演员：张颂文');
  assert.equal(await count('全部'),actorTotal);
  await input.fill('客串');
  await input.press('Enter');
  assert.equal(await count('全部'),'22');
  console.log('✓ 中英文标点、键盘选词、追加客串和同集保留字段范围');

  const combined = [...actorWorks,...otherWorks].sort();
  await begin(actor);
  await input.press(',');
  await input.fill('海报');
  await submit.click();
  const commaTotal = await count('全部');
  assert.equal(await chip('keyword').textContent(),'关键词：张颂文');
  assert.ok(+commaTotal > +actorPosters);
  for (const query of ['关键词：张颂文 海报','海报 关键词：张颂文','张颂文,海报']) {
    await begin(query);
    await submit.click();
    assert.equal(await count('全部'),commaTotal,query);
  }
  for (const [word, enter] of [[actor,true],['颂文',false]]) {
    await begin(word);
    if (enter) await input.press('Enter');
    else await submit.click();
    assert.equal(await chip('keyword').count(),1,word+' 未选词时应保留为关键词');
    assert.ok((await chip('keyword').innerText()).includes(word));
    assert.equal(await chip('person').count(),0);
    assert.equal(await chip('show').count(),0);
    assert.deepEqual(await works(),combined,word+' 应覆盖演员、片名、角色和集名');
    const total = await count('全部');
    await posters();
    assert.ok((await chip('keyword').innerText()).includes(word));
    const narrowed = await works();
    assert.ok(narrowed.includes(title) && narrowed.includes('狂飙'));
    assert.ok(narrowed.every(k=>combined.includes(k)));
    await chip('type').click();
    await submit.click();
    assert.equal(await chip('type').count(),0);
    assert.deepEqual(await works(),combined);
    assert.equal(await count('全部'),total);
    console.log('✓ 未选词直接检索「'+word+'」跨类匹配，追加和移除海报可恢复原结果');
  }
  await chip('keyword').click();
  await submit.click();
  assert.equal(await page.locator('#queryTerms .term').count(),0);
  assert.ok(await page.locator('#side').isHidden());
  assert.equal(await page.locator('#main h1').first().innerText(),'全部作品');
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
  site.close();
  site.closeAllConnections();
}
