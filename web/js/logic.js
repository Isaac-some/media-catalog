'use strict';

// 叶子是界面上的条件编号，分组保持输入顺序，便于回显及删除时重新编号。
function logicGroup(op, items) {
  const kept = items.flatMap(item => item == null ? [] : item.op === op ? item.items : [item]);
  return kept.length > 1 ? {op, items:kept} : kept[0] ?? null;
}

function remapLogic(tree, mapFn) {
  if (tree == null) return null;
  if (typeof tree === 'number') return mapFn(tree) ?? null;
  return logicGroup(tree.op, tree.items.map(item => remapLogic(item, mapFn)));
}

// Editing, the live preview and the result chips use the same grouping.
function formatLogic(tree, label = String, symbol = String) {
  if (tree == null) return '';
  if (typeof tree === 'number') return label(tree);
  return tree.items.map(item => {
    const text = formatLogic(item, label, symbol);
    return item.op && (item.locked || item.op !== tree.op) ? symbol('(') + text + symbol(')') : text;
  }).join(' ' + symbol(tree.op === 'all' ? '且' : '或') + ' ');
}

function parseLogic(text, count) {
  const source = text.trim().replace(/[０-９（）]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  if (!source && !count) return null;
  if (!source) throw Error('请填写条件编号和关系，或恢复默认关系。');
  if (!count) throw Error('请先添加条件。');
  // 保留无法识别的字符，使拼写错误、相邻数字和多余的括号都无法悄悄生效。
  const tokens = source.match(/\d+|and|or|&&|\|\||\S/gi).map(raw => {
    if (/^(?:and|&&)$/i.test(raw)) return '且';
    if (/^(?:or|\|\|)$/i.test(raw)) return '或';
    if (/^(?:\d+|[且或()])$/.test(raw)) return raw;
    throw Error('只能填写条件编号、「且」、「或」和括号。');
  });
  let cursor = 0;
  const used = new Set();
  function atom(depth) {
    const token = tokens[cursor++];
    if (token === '(') {
      if (depth >= 64) throw Error('括号嵌套过深，请简化组合。');
      const inside = expression(depth+1);
      if (cursor === tokens.length) throw Error('缺少右括号。');
      if (tokens[cursor++] !== ')') throw Error('条件编号之间需要「且」或「或」。');
      return inside;
    }
    if (!token || !/^\d+$/.test(token)) throw Error('此处需要条件编号或左括号。');
    const number = Number(token);
    if (!number || number > count) throw Error('没有编号为 ' + token + ' 的条件。');
    if (used.has(number)) throw Error('条件 ' + number + ' 重复了，每个编号只填一次。');
    used.add(number);
    return number;
  }
  // 先解析连续的「且」，再合并「或」。只有括号会增加递归深度。
  function expression(depth) {
    const groups = [];
    do {
      const terms = [atom(depth)];
      while (tokens[cursor] === '且') {
        cursor++;
        terms.push(atom(depth));
      }
      groups.push(logicGroup('all', terms));
      if (tokens[cursor] !== '或') break;
      cursor++;
    } while (true);
    return logicGroup('any', groups);
  }
  const result = expression(0);
  if (tokens[cursor] === ')') throw Error('多了一个右括号。');
  if (cursor !== tokens.length) throw Error('条件编号之间需要「且」或「或」。');
  for (let i=1; i<=count; i++)
    if (!used.has(i)) throw Error('遗漏了条件 ' + i + '，请补上编号或删除该条件。');
  return result;
}

// Explicit brackets are an editing choice. Keep them even when both sides
// use the same operator. Only the query planner needs the simplified tree.
function visualGroup(op, children, locked = false) {
  const items = children.flatMap(child => child == null ? [] :
    child.op === op && !child.locked ? child.items : [child]);
  if (items.length < 2) return items[0] ?? null;
  return locked ? {op, items, locked:true} : {op, items};
}
function mapVisual(node, fn) {
  if (node == null || !node.op) return node == null ? null : fn(node);
  return visualGroup(node.op, node.items.map(x => mapVisual(x, fn)), node.locked);
}

// Each control addresses one gap in its own group. A change binds just
// the two adjacent operands, with their existing subgroups intact.
function changeJoin(node, [at, ...path], op) {
  const items = node.items.slice();
  if (path.length) items[at] = changeJoin(items[at], path, op);
  else if (items.length === 2) return visualGroup(op, items, node.locked);
  else items.splice(at, 2, visualGroup(op, items.slice(at, at+2)));
  return visualGroup(node.op, items, node.locked);
}
function groupPicked(node, picks, op) {
  const selected = new Set(picks);
  const first = Math.min(...picks);
  const group = visualGroup(op, picks.map(i=>node.items[i]), true);
  return visualGroup(node.op, node.items.map((item,i)=>
    i === first ? group : selected.has(i) ? null : item));
}
