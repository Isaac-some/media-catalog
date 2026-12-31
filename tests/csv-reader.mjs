import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const context = vm.createContext({TextDecoder});
vm.runInContext(await readFile(new URL('../web/js/csv-reader.js',import.meta.url),'utf8'),context);
const rows = value => Array.from(value, row => Array.from(row));
const parse = text => rows(context.csvParse(text));
const read = async data => rows(await context.csvReadFile(new File([data],'清单.csv')));

test('保留空行、空格、空值、前导零与重复列，不增加尾部记录', () => {
  for (const end of ['\r\n','\n','\r']) {
    const expected = [['作品','作品','编号'],[' 教父 ','','001'],[''],['  '],['','','']];
    const data = ['作品,作品,编号',' 教父 ,,001','','  ',',,'].join(end);
    assert.deepEqual(parse(data),expected);
    assert.deepEqual(parse(data+end),expected);
    assert.deepEqual(parse(end+end),[[''],['']]);
  }
  assert.deepEqual(parse('\ufeff"甲","乙"\n""\n四,五,六'),[['甲','乙'],[''],['四','五','六']]);
  assert.deepEqual(parse('=1+1'),[['=1+1']]);
});

test('引号内的逗号、制表符、换行、转义和双引号不拆列', () => {
  assert.deepEqual(parse('标题,备注\r\n"教父,续集","甲\r\n乙\n丙\t""引文"""\r\n'),[
    ['标题','备注'],['教父,续集','甲\r\n乙\n丙\t"引文"'],
  ]);
  assert.deepEqual(parse('""""\n"一,二"'),[['"'],['一,二']]);
  assert.deepEqual(parse('\n姓名\t片名\r\n甲,乙\t"上;下"\n'),[[''],['姓名','片名'],['甲,乙','上;下']]);
  assert.deepEqual(parse('价格;备注\n1,30;"a;b, c"\n2,50;乙'),[['价格','备注'],['1,30','a;b, c'],['2,50','乙']]);
});

test('UTF-8、UTF-8 BOM、UTF-16 大小端和中文 Excel 的 GB18030', async () => {
  const text = '片名,演员\r\n狂飙,张颂文';
  const le = Buffer.from('\ufeff'+text,'utf16le');
  const gb = Buffer.from('c6acc3fb2cd1ddd4b10d0abff1ecad2cd5c5cbcccec4','hex');
  for (const data of [text,'\ufeff'+text,le,Buffer.from(le).swap16(),gb]) {
    assert.deepEqual(await read(data),[['片名','演员'],['狂飙','张颂文']]);
  }
  assert.deepEqual(await read(Buffer.from('b5e7d3b02c95328236','hex')),[['电影','𠀀']]);
});

test('损坏的引号指出记录与列，空文件、二进制和无法读取的文件有中文提示', async () => {
  for (const bad of ['"未闭合','"词"附加','非法"引号']) {
    assert.throws(()=>parse('甲,乙\n1,'+bad),/第 2 行第 2 列.*双引号/);
  }
  for (const data of ['', '\ufeff']) await assert.rejects(read(data),/空/);
  for (const data of ['PK\x03\x04','%PDF-1.7','a\x00b',Uint8Array.of(255,254,1),Uint8Array.of(239,187,191,255)]) {
    await assert.rejects(read(data),/文本表格/);
  }
  await assert.rejects(context.csvReadFile(null),/选择/);
  await assert.rejects(context.csvReadFile({arrayBuffer:async()=>{throw Error('disk');}}),/无法读取/);
});

test('10 MB、100001 行、200 万单元格允许等于上限，超限即停止', async () => {
  const bytes = 10*1024*1024;
  let attempted = false;
  await assert.rejects(context.csvReadFile({size:bytes+1,arrayBuffer(){attempted=true;}}),/10 MB/);
  assert.equal(attempted,false);
  assert.equal((await read('a'.repeat(bytes)))[0][0].length,bytes);
  assert.equal(context.csvParse('\n'.repeat(100001)).length,100001);
  assert.throws(()=>context.csvParse('\n'.repeat(100002)),/100001 行/);
  const full = (','.repeat(19)+'\n').repeat(100000);
  assert.equal(context.csvParse(full).length,100000);
  assert.throws(()=>context.csvParse(full+'x'),/200 万/);
});
