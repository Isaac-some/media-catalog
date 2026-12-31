// Exercise the static UI with one phrase appearing in four unrelated fields.
// Only the intercepted catalog response changes. All stored IDs and files stay intact.
import { filterRelation, lookup, toggleValue } from './test-search.mjs';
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
  const chip = field => page.locator('#appliedTerms [data-field="'+field+'"]');
  const open = () => page.locator('#main [data-act=filter]').click();
  const apply = () => page.locator('#filters button[type=submit]').click();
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
    await open();
    await toggleValue(page,'type','海报');
    await apply();
    assert.match(await chip('type').innerText(), /海报/);
    assert.equal(await count('全部'), await count('海报'));
  };
  await begin(actor);
  assert.equal(await page.locator('#searchForm [data-field], [data-act=draftOpen]').count(),0);
  const suggestion = page.locator('#inlineOptions .option').filter({has:page.getByText(actor,{exact:true})});
  assert.match(await suggestion.locator('em').innerText(), /演员/);
  await suggestion.click();
  await submit.click();
  assert.equal(await input.inputValue(),actor);
  assert.equal(await chip('person').count(),0);
  const all = await works();
  for (const name of [...otherWorks,'狂飙']) assert.ok(all.includes(name),'模糊搜索应包含 '+name);
  const total = await count('全部');
  await open();
  await page.locator('#preciseKeywords [data-precise-convert][data-field=person]').first().click();
  await apply();
  assert.equal(await input.inputValue(),'');
  assert.equal(await chip('person').textContent(),'演员：张颂文');
  const actorWorks = await works();
  assert.ok(actorWorks.includes('狂飙'));
  for (const name of otherWorks) assert.ok(!actorWorks.includes(name),'演员条件混入 '+name);
  assert.deepEqual(all, [...actorWorks,...otherWorks].sort());
  const actorPosters = await count('海报');
  await posters();
  assert.equal(await count('全部'),actorPosters);
  assert.deepEqual(await works(),actorWorks);
  await chip('type').click();
  assert.equal(await chip('type').count(),0);
  assert.deepEqual(await works(),actorWorks);
  console.log('✓ 同名的演员、作品、角色和集名都可模糊搜索，转为演员后只查名单，海报仅来自对应作品');

  for (const [field,work] of Object.entries(matches)) {
    await page.locator('.brand').click();
    await open();
    await lookup(page,field,actor);
    await page.locator('#preciseOptions [data-field='+field+']').filter({hasText:actor}).first().click();
    await apply();
    if (field==='show') assert.ok((await chip('show').innerText()).includes(title));
    assert.equal(await chip('person').count(),0);
    assert.deepEqual(await works(),[work], field+' 只应定位到对应作品');
  }
  console.log('✓ 选择片名、角色、集名候选分别定位到不同作品');

  for (const q of ['演员：张颂文','海报','4K','2023','宽度≥1920','Breaking Bad','24']) {
    await begin(q);
    await input.press('Enter');
    assert.equal(await input.inputValue(),q);
    assert.deepEqual(await page.evaluate(()=>draft.map(t=>t.key)),['keyword'],q+' 不应变成字段筛选');
    if (q==='海报') assert.equal(await count('全部'),'0');
    if (q==='Breaking Bad') assert.ok((await works()).includes('绝命毒师'));
    if (q==='24') assert.ok((await works()).length<24,'编号中的数字不应匹配片名');
  }
  await begin('颂文');
  await input.press('Enter');
  assert.equal(await count('全部'),total);
  await posters();
  assert.ok(Number(await count('全部'))>Number(actorPosters));
  await begin('张颂文、绝命毒师');
  await input.press('Enter');
  assert.deepEqual(await works(),['绝命毒师']);
  await open();
  const keywordMode = filterRelation(page,'keyword');
  assert.equal(await keywordMode.current(),'all');
  await keywordMode.set('any');
  await apply();
  assert.equal(await page.locator('#appliedTerms [data-relation=keyword]').inputValue(),'any');
  await page.locator('#appliedTerms [data-relation=keyword]').selectOption('all');
  assert.deepEqual(await works(),['绝命毒师']);
  await page.locator('#appliedTerms [data-relation=keyword]').selectOption('any');
  assert.ok((await works()).includes('狂飙'));
  await chip('keyword').last().click();
  assert.equal(await input.inputValue(),actor);
  assert.deepEqual(await works(),all);
  await page.locator('#clearQ').click();
  assert.equal(await input.inputValue(),'');
  assert.equal(await page.locator('#appliedTerms .term').count(),0);
  assert.ok(await page.locator('#side').isHidden());
  assert.equal(await page.locator('#main h1').first().innerText(),'全部作品');
  assert.deepEqual(errors,[]);
  console.log('✓ 数值和类型不自动转精准条件，英文原名、关键词交并及清空有效');
} finally {
  await browser.close();
  site.close();
}
