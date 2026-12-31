// BASE_URL optionally points to the same demo deployed under a subdirectory.
// Fixtures stay in browser memory. No CSV files are read from the user's device.
import { addType, selectFilters } from './test-search.mjs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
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
  const page = await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const r = route.request(), url = new URL(r.url());
    if (url.origin !== base.origin || r.method() !== 'GET' || r.resourceType() === 'media' ||
        /csv-probe|\.mp4\b/i.test(url.href)) {
      errors.push(r.method()+' '+url.pathname);
      return route.abort();
    }
    return route.continue();
  });
  await page.goto(base.href,{waitUntil:'domcontentloaded',timeout:60000});
  await page.locator('#main .showCard').first().waitFor({timeout:60000});

  const modal = page.locator('#modal[open]');
  const header = modal.locator('#csvHeader'), column = modal.locator('#csvColumn');
  const field = modal.locator('#csvField'), apply = modal.locator('#csvApply');
  const chip = page.locator('#appliedTerms [data-field="csv"]');
  const type = page.locator('#appliedTerms [data-field="type"]');
  const home = () => page.locator('.brand').click();
  const open = async () => {
    await page.locator('#csvSearch').click();
    await modal.locator('#csvFile').waitFor({state:'attached'});
  };
  const upload = text => modal.locator('#csvFile').setInputFiles({
    name:'csv-probe.csv',mimeType:'text/csv',buffer:Buffer.from(text),
  });
  const submit = async () => {
    await apply.click();
    await modal.waitFor({state:'hidden'});
    assert.equal(await chip.count(),1,'整列合并为一个可移除条件');
  };
  const mapping = async (expected, label) => {
    assert.equal(await field.inputValue(),expected,label);
    assert.equal(await apply.isDisabled(),!expected,label);
  };
  const confirm = async (kind, col = 0) => {
    await column.selectOption(String(col));
    await field.selectOption(kind);
    await submit();
  };
  const importList = async (kind, values) => {
    await open();
    await upload(['检索值',...values].join('\n'));
    await header.check();
    await confirm(kind);
  };
  const search = q => selectFilters(page,q);
  // Count unique originals on screen, compare all ownership records in the export.
  const scope = () => page.evaluate(() => {
    const { keys, total, selected } = resultScope();
    return {total, selected, keys:[...keys].sort()};
  });
  const check = async (total, keys) => {
    const actual = await scope();
    assert.equal(actual.selected,false,'导入不能自动勾选结果');
    assert.equal(actual.total,total,'应按原件去重');
    assert.deepEqual(actual.keys,[...new Set(keys)].sort(),'导出归属超出或缺少命中项');
    const count = await page.locator('#main [data-act="kind:全部"] small').innerText();
    assert.equal(Number(count.replaceAll(',','')),total);
  };
  const reference = async query => {
    await home();
    await search(query);
    const result = await scope();
    assert.ok(result.total,query);
    return result.keys;
  };
  const drama = await reference('片名：狂飙');
  const movie = await reference('片名：教父');
  const actor = await reference('演员：张颂文');
  const brando = await reference('演员：马龙·白兰度');
  const episode = await reference('集名：指导组入驻京海调查');
  const namesake = await reference('集名：教父');
  const both = [...drama,...movie];
  const only = kind => both.filter(k => k.startsWith('[') && JSON.parse(k)[2] === kind);

  await home();
  await open();
  assert.ok(await header.isChecked());
  assert.ok(await apply.isDisabled());
  const fields = {show:'片名',person:'演员',role:'角色',episodeTitle:'集名',
    file:'原件编号',work:'作品号',tmdb:'TMDB 编号',imdb:'IMDb 编号'};
  const near = ['演员名','演员 ',' 演员','演 员','剧名','actor','TMDB编号','tmdb 编号','IMDB 编号','关键词'];
  const labels = [...Object.values(fields),...near];
  await upload(labels.join(',')+'\n'+labels.map(()=>'教父').join(','));
  await column.waitFor();
  const options = await field.locator('option').evaluateAll(items=>items.map(o=>o.value).filter(Boolean));
  assert.deepEqual(options.sort(),Object.keys(fields).sort(),'CSV 仅提供 8 个精确检索字段');
  for (const [i,label] of labels.entries()) {
    await column.selectOption(String(i));
    await mapping(Object.keys(fields)[i] || '',JSON.stringify(label));
  }
  await field.selectOption('show');
  await mapping('show','手动指定片名后可以提交');
  await column.selectOption('8');
  await mapping('','切换至未识别列时不保留上次手动映射');
  await column.selectOption('1');
  await mapping('person','回到逐字一致的表头时自动匹配');
  await header.uncheck();
  await mapping('','未声明表头时不能按首行自动匹配');
  await header.check();
  await mapping('person','恢复首行表头后重新识别');
  console.log('✓ 8 个标准表头逐字匹配，别名、空格和大小写差异均要求手动映射');

  await upload('\uFEFF备注,片名,演员\r\n"唐人街,探案",狂飙,张颂文\r\n' +
    '"第一行\r\n""第二行""",教父,教父\r\n绝命毒师, 狂飙 ,张颂文\r\n门徒,,\r\n');
  await column.selectOption('1');
  assert.deepEqual(await column.locator('option').evaluateAll(items =>
    items.map(o=>o.value).filter(v=>/^\d+$/.test(v))), ['0','1','2']);
  const summary = await modal.locator('#csvSummary').innerText();
  for (const re of [/有效\s*2\b/, /空值\s*1\b/, /重复\s*1\b/])
    assert.match(summary,re);
  await mapping('show');
  await submit();
  await check(294,both);

  const action = key => page.locator('[data-act="'+key+'"]:visible').first().click();
  await action('export');
  await action('fldOpen');
  await page.locator('[data-fld="作品号"]').check();
  await action('fldSave');
  const [download] = await Promise.all([page.waitForEvent('download'),action('expCsv')]);
  const lines = (await readFile(await download.path(),'utf8')).trim().split(/\r?\n/);
  assert.equal(lines.shift(),'"作品号"');
  assert.equal(lines.length,both.length);
  assert.deepEqual([...new Set(lines)].sort(),['"movie_238"','"tv_210757"']);
  await page.keyboard.press('Escape');
  console.log('✓ 表头、引号、换行、空值与重复值处理正确，两部作品命中 294 条，下载清单只含对应归属');

  for (const [kind,n] of [['海报',20],['预览片段',2]]) {
    await addType(page,kind);
    assert.equal(await chip.count(),1);
    assert.equal(await type.count(),1);
    await check(n,only(kind));
    await type.click();
    await check(294,both);
  }
  await open();
  await column.selectOption('2');
  await field.selectOption('person');
  await modal.getByText('取消',{exact:true}).click();
  await check(294,both);
  await open();
  await column.waitFor({state:'visible'});
  assert.equal(await column.inputValue(),'1','取消后不覆盖已生效的列');
  assert.equal(await field.inputValue(),'show');
  await confirm('person',2);
  await check(305,actor); // 教父 is a title, not an actor.
  await chip.click();
  assert.equal(await chip.count(),0);
  assert.ok(await page.locator('#side').isHidden());
  console.log('✓ 追加与移除类型、取消、换列重新检索及移除整列均保持正确范围');

  await open();
  await upload('狂飙,门徒\n教父,绝命毒师');
  await header.uncheck();
  await column.selectOption('0');
  await mapping('','没有表头时必须手动映射');
  await field.selectOption('show');
  await submit();
  await check(294,both);
  await open();
  await column.waitFor();
  assert.equal(await header.isChecked(),false);
  await mapping('show','再次打开时保留已应用的手动映射');
  await field.selectOption('person');
  await modal.getByText('取消',{exact:true}).click();
  await check(294,both);
  await open();
  await column.waitFor();
  await mapping('show','取消更改后重新打开仍为片名');
  await modal.getByText('取消',{exact:true}).click();
  await page.locator('#appliedTerms [data-act="draftReset"]').click();
  assert.equal(await chip.count(),0);
  assert.ok(await page.locator('#side').isHidden());
  await importList('person',[' 张颂文 ','颂文','教父','3084','马龙白兰度','马龙· 白兰度']);
  await check(305,actor); // 3084 是《教父》演员马龙·白兰度的编号，不是姓名。
  await home();
  await importList('show',[' 教父 ','狂','狂 飙','张颂文','tv_210757']);
  await check(4,movie);
  await home();
  await importList('role',['Gao Qiqiang','don vito corleone','Don  Vito Corleone']);
  await check(290,drama);
  await home();
  await importList('role',['Gao Qiqiang','Don Vito Corleone']);
  await check(294,both);
  await home();
  await importList('episodeTitle',['指导组入驻京海调查','教父']);
  await check(7,[...episode,...namesake]); // 另有一集也叫《教父》，不应带出同名电影。
  await home();
  await importList('file',['T0117','B0565','T011','t0118','教父']);
  await check(2,['["T0117","tv_210757_1_1","剧照"]','["B0565","tv_1396_1_1","剧照"]']);
  console.log('✓ 无表头首行保留，手动映射取消不覆盖，数据仅忽略首尾空白，不接受部分值或跨字段命中');

  await home();
  await addType(page,'海报');
  await open();
  await upload('序号,备注,演员,地区,片名\n1,教父,张颂文,中国,狂飙\n2,狂飙,马龙·白兰度,美国,教父');
  await column.selectOption('4');
  assert.equal(await field.inputValue(),'show');
  await modal.locator('#csvPreview [data-col="4"][aria-pressed="true"]').waitFor();
  await apply.click();
  await check(20,only('海报'));
  await type.click();
  await open();
  await modal.locator('#csvColumn').waitFor();
  await modal.locator('#csvPreview [data-col="2"]').click();
  assert.equal(await field.inputValue(),'person');
  await apply.click();
  assert.deepEqual((await scope()).keys,[...new Set([...actor,...brando])].sort());
  for (const [kind,id] of [['work','movie_238'],['tmdb','238'],['imdb','tt0068646']]) {
    await home();
    await importList(kind,[id]);
    await check(4,movie);
  }
  await home();
  await importList('person',['颂文','教父','1086250']);
  assert.equal((await scope()).total,0);
  await page.getByText('所选列在当前资源库中没有匹配项',{exact:false}).first().waitFor();
  console.log('✓ 已有条件、宽表选列、演员名单合并、三种编号及无匹配结果均通过');

  const before = await scope();
  await open();
  await upload('片名\n"狂飙');
  await modal.locator('#csvError').filter({hasText:'引号'}).waitFor();
  assert.ok(await apply.isDisabled());
  await page.keyboard.press('Escape');
  assert.deepEqual(await scope(),before,'错误文件不应覆盖之前的检索');
  await home();
  const markup = '<img data-csv-probe src=/csv-probe.png>';
  await open();
  await upload(markup+'\n'+markup+'\n教父');
  await header.check();
  await column.selectOption('0');
  assert.equal(await page.locator('[data-csv-probe]').count(),0);
  await confirm('show');
  await check(4,movie);
  assert.equal(await page.locator('[data-csv-probe]').count(),0);
  assert.deepEqual(errors,[]);
  console.log('✓ 错误文件保留原检索，CSV 内容不作为 HTML 执行，无外传、上传或视频请求');
} finally {
  await browser.close();
  site?.close();
  site?.closeAllConnections();
}
