// Run independently with node tests/cover-art.mjs. All simulated failures stay in the browser.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';

const server = createApp({api:false});
const browser = await chromium.launch({channel:'chrome'});
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(8000);
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', req => requests.push(req.url()));
  await page.goto(url);
  await page.locator('.showCard').first().waitFor();
  const stats = await page.evaluate(() => {
    const counts = {original:0, credited:0, empty:0};
    const template = document.createElement('template');
    const total = all.length;
    for (const n of DATA.nodes) {
      const before = [n.direct.length,n.deep.length,n.files.length].join();
      template.innerHTML = artTile(n);
      const image = template.content.querySelector('img');
      const credit = template.content.querySelector('.coverCredit');
      if (image?.hasAttribute('src')) throw Error('Eager load on ' + n.key);
      if (image) {
        const owner = !credit ? n : credit.textContent === '整剧封面' ? n.show : n.parent;
        if (!owner.direct.some(f => IMAGES[f.id] === image.dataset.thumb)) throw Error('Wrong owner ' + n.key);
        if (credit && n.direct.some(f => ['海报','背景图','剧照'].includes(f.kind) && IMAGES[f.id]))
          throw Error('Skipped local artwork ' + n.key);
        counts[credit ? 'credited' : 'original']++;
      } else {
        if (!template.content.textContent.includes('暂无封面')) throw Error('Blank tile ' + n.key);
        counts.empty++;
      }
      if ([n.direct.length,n.deep.length,n.files.length].join() !== before || all.length !== total)
        throw Error('Changed inventory ' + n.key);
    }
    return counts;
  });
  assert.ok(stats.credited > 0 && stats.original > 0);
  console.log('✓ Ownership and unchanged inventory',stats);
  const test = await page.evaluate(() => {
    const work = nodes.tv_210757, season = nodes.tv_210757_1;
    const unused = {...work,direct:[],cover:'',poster:'',back:'',name:'<无图作品>'};
    unused.show = unused;
    const orphan = {...nodes.tv_210757_1_1,show:unused,parent:season,direct:[],cover:'',still:''};
    return {
      seasonHero:hero(season).includes(BIG[season.poster] || IMAGES[season.poster]),
      missingSeason:artTile(nodes.tv_243643_1),
      inheritedSeason:artTile(nodes.tv_186_1),
      parentSeason:artTile(orphan),
      card:showCard(unused),
      hero:hero(unused),
      emptyEpisode:artTile({...orphan,parent:{...season,direct:[],poster:'',cover:''}}),
    };
  });
  assert.ok(test.seasonHero);
  assert.match(test.missingSeason,/整剧封面/);
  assert.match(test.inheritedSeason,/整剧封面/);
  assert.match(test.parentSeason,/本季封面/);
  for (const markup of [test.card,test.hero,test.emptyEpisode]) {
    assert.match(markup,/暂无封面/);
    assert.doesNotMatch(markup,/<img/);
  }
  assert.match(test.card,/&lt;无图作品&gt;/);
  assert.match(test.emptyEpisode,/第 1 集/);
  console.log('✓ Season, parent and empty artwork, including escaped titles');
  // The only poster of this work is deliberately unavailable. Verify an actual failed network request.
  const poster = await page.evaluate(() => nodes.tv_124860.poster);
  await page.route('**/data/media.json', async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.images[poster] = json.large[poster] = './unavailable-cover.webp';
    await route.fulfill({response,json});
  });
  await page.goto(url + '?work=tv_124860');
  await page.locator('.levelHero .missingArt').waitFor();
  await page.locator('.seasonPoster .missingArt').first().waitFor();
  assert.equal(await page.locator('.levelHero .navArt img, .seasonPoster .navArt img').count(),0);
  assert.ok(requests.some(s => s.endsWith('/unavailable-cover.webp')));
  assert.ok(!requests.some(s => s.endsWith('.mp4')));
  assert.deepEqual(errors,[]);
  console.log('✓ Broken image fallback, no video preload or runtime errors');
} finally {
  await browser.close();
  server.close();
  server.closeAllConnections();
}
