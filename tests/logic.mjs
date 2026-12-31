import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const context = vm.createContext({}, {codeGeneration:{strings:false, wasm:false}});
vm.runInContext(await readFile(new URL('../web/js/logic.js',import.meta.url),'utf8'),context);
const {parseLogic, formatLogic, remapLogic, logicGroup} = context;
const canonical = (s,n) => formatLogic(parseLogic(s,n));

test('多种输入方式得到同一组合，括号优先，其次且，最后或', () => {
  assert.equal(parseLogic('  ',0),null);
  assert.equal(formatLogic(null),'');
  assert.equal(parseLogic('（ １ ）',1),1);
  for (const input of ['(1或2)且3','（１ OR ２）aNd 3','(1||2) && 3','((1 或 2) 且 3)']) {
    const tree = parseLogic(input,3);
    assert.deepEqual(structuredClone(tree),{op:'all',items:[{op:'any',items:[1,2]},3]});
    assert.equal(formatLogic(tree),'(1 或 2) 且 3');
  }
  assert.equal(canonical('1 或 2 且 3 OR 4',4),'1 或 (2 且 3) 或 4');
  assert.equal(canonical('3 && (1 AND 2)',3),'3 且 1 且 2');
  assert.equal(canonical('３oR(2或1)',3),'3 或 2 或 1');
  assert.equal(canonical('１０或9或8或7或6或5或4或3或2或1',10),'10 或 9 或 8 或 7 或 6 或 5 或 4 或 3 或 2 或 1');
});

test('展开条件时保留表达式中的顺序和括号，不替换字段值里的数字', () => {
  const labels = ['演员：张颂文','片名：教父 2','资源类型：海报'];
  const tree = parseLogic('(2 或 1) 且 3', 3);
  assert.equal(formatLogic(tree, n => labels[n-1]), '(片名：教父 2 或 演员：张颂文) 且 资源类型：海报');
  assert.equal(formatLogic(tree), '(2 或 1) 且 3');
});

test('漏号、越界、重复与语法错误均有明确提示，不把表达式当作脚本执行', () => {
  for (const [input,n,reason] of [
    ['1',0,/添加条件/], [' ',1,/请填写/], ['1或3',3,/遗漏.*2/], ['0',1,/没有编号/],
    ['1且2或4',3,/没有编号.*4/], ['2或(1且２)',2,/2.*重复/], ['1或01',1,/重复/],
    ['(1且2',2,/缺少右括号/], ['1或2)',2,/多.*右括号/], ['()且1',1,/编号/],
    ['1 2',2,/之间/], ['1(2)',2,/之间/], ['(1 2)',2,/之间/], ['1且或2',2,/编号/],
    ['且1',1,/编号/], ['1 OR',1,/编号/], ['1|2',2,/只能填写/], ['1 & 2',2,/只能填写/],
    ['1 || (globalThis.executed=true)',1,/只能填写/], ['('.repeat(65)+'1'+')'.repeat(65),1,/过深/],
  ]) assert.throws(()=>parseLogic(input,n),reason,input);
  assert.equal(context.executed,undefined);
});

test('移除、替换、重排编号不改变原树，不留下孤立运算符或空组', () => {
  const original = parseLogic('(1 或 2) 且 3',3);
  const reduced = remapLogic(original,i => i===1 ? null : i-1);
  assert.equal(formatLogic(reduced),'1 且 2');
  assert.equal(remapLogic(original,i=>i===3 ? 1 : null),1);
  assert.equal(remapLogic(original,()=>null),null);
  assert.equal(remapLogic(null,()=>1),null);
  const expanded = remapLogic(original,i=>i===2 ? logicGroup('any',[2,4]) : i);
  assert.equal(formatLogic(expanded),'(1 或 2 或 4) 且 3');
  assert.equal(formatLogic(original),'(1 或 2) 且 3');
});

test('生成不同深度和行数的组合，规范化、删除及重新编号后始终可解析', () => {
  let seed = 31;
  const random = n => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 16) % n);
  function build(start,n) {
    if (n===1) return start;
    const left = 1+random(n-1);
    const items = [build(start,left),build(start+left,n-left)];
    return logicGroup(random(2)?'any':'all',random(2)?items:items.reverse());
  }
  for (let n=1;n<=32;n++) for (let j=0;j<12;j++) {
    const tree = build(1,n);
    assert.deepEqual(structuredClone(parseLogic(formatLogic(tree),n)),structuredClone(tree));
    const remove = 1+random(n);
    const next = remapLogic(tree,i=>i===remove ? null : i-(i>remove));
    assert.deepEqual(structuredClone(parseLogic(formatLogic(next),n-1)),structuredClone(next));
  }
});

test('可视化分组保留明确括号，切换连接只影响相邻条件，删项后收起单项组', () => {
  const {changeJoin,groupPicked,mapVisual} = context;
  const initial = logicGroup('all',[1,2,3,4]);
  const picked = groupPicked(initial,[0,2],'all');
  assert.equal(formatLogic(picked),'(1 且 3) 且 2 且 4');
  assert.equal(formatLogic(changeJoin(picked,[0,0],'any')),'(1 或 3) 且 2 且 4');
  assert.equal(formatLogic(changeJoin(picked,[0],'any')),'((1 且 3) 或 2) 且 4');
  assert.equal(formatLogic(mapVisual(picked,n=>n===3?null:n)),'1 且 2 且 4');
  assert.equal(formatLogic(initial),'1 且 2 且 3 且 4');
});
