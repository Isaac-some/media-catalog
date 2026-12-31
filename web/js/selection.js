'use strict';
const selUses = new Map(),
  selGroups = new Map(),
  selDirect = new Map(),
  selOpened = new Set();
const selKinds = ['整剧', '整季', '整集'];
// Use the same ordered key for selection, the tree and export. A shared file can
// have multiple owners, so indexing by the file identifier alone is unsafe.
for (const n of DATA.nodes) selDirect.set(n.key, []);
for (const n of DATA.nodes) for (const f of n.direct) {
  for (const u of f.uses) if (u.node === n) {
    const key = expUseId(u);
    if (!selUses.has(key)) selDirect.get(n.key).push(key);
    selUses.set(key, u);
  }
}
function selBranch(n) {
  if (!selGroups.has(n.key))
    selGroups.set(n.key, [n.key, ...selDirect.get(n.key), ...n.children.flatMap(selBranch)]);
  return selGroups.get(n.key);
}
const orderedKeys = works.flatMap(selBranch);
const keyOrder = new Map(orderedKeys.map((k,i) => [k,i]));
// 浏览库存、播放预览和翻页不扩大默认导出范围。按用途筛选，避免跨集复用的文件带出其他集。
let resultKeys = new Set(),
  visibleKeys = new Set();
// 同一批结果内，开关预览、勾选一集时不重写其他卡片。切换范围时重新核对。
let pickStates = new WeakMap();
function updateResultKeys() {
  pickStates = new WeakMap();
  const query = st.inventory ? { ...st, inventory: false } : st;
  resultKeys = new Set();
  for (const x of shownHits) {
    if (x.isNode) {
      if (query === st || valid(x, query.node, query.tab, query)) resultKeys.add(x.key);
    } else for (const u of activeUses(x, query)) resultKeys.add(expUseId(u));
  }
  // 放宽范围后手动勾选的文件可以导出。只打开预览不改变命中。
  if (st.episodeAll && st.node?.lv === 2) visibleKeys = new Set(selBranch(st.node));
  else if (st.inventory) {
    visibleKeys = new Set(
      shownHits.flatMap((x) => (x.isNode ? [x.key] : shownUses(x).map(expUseId))),
    );
  } else visibleKeys = resultKeys;
}
function selHere() {
  return [...resultKeys];
}
// 唯一一季在整剧的「全部」中代表整剧这一组。季页、单条资料和多季剧仍按真实归属选择。
// 只改变入口指向的分组，不改变目录计数、文件归属或导出树。
function pickGroup(x, b) {
  if (st.mode !== 'A' && b.classList.contains('markPick')) return null;
  if (x.lv === 1 && x.num > 0 && x.show.children.length === 1 &&
      kindFor(st) === '全部' && !st.node?.lv && !st.direct) return x.show;
  return x;
}
function pickName(x, b) {
  return full(x) + (x.lv === 1 && pickGroup(x, b) === x.show ? '（单季剧，含整剧直属）' : '');
}
function selKeys(b) {
  const x = records[b.dataset.pick];
  if (x.isNode) {
    // 平铺/列表每行就是一条资料。目录、分组卡片、页头选择分组下的命中。
    const group = pickGroup(x, b);
    return (group ? selBranch(group) : [x.key]).filter((key) => resultKeys.has(key));
  }
  const { owner, usage } = b.dataset;
  return uniq(
    shownUses(x)
      .filter((u) => (!owner || u.node.key === owner) && (!usage || u.kind === usage))
      .map(expUseId),
  );
}
function resultSelection() {
  return new Set([...st.batch].filter((k) => visibleKeys.has(k)));
}
function resultScope() {
  const selected = resultSelection();
  const keys = selected.size ? selected : resultKeys;
  return { keys, selected: !!selected.size, total: selTotals(keys).count };
}
function selCount(keys, picks = st.picked) {
  let hits = 0;
  for (const k of keys) if (picks.has(k)) hits++;
  return hits;
}
function selState(keys, picks = st.picked) {
  const n = selCount(keys, picks);
  return !n ? 'false' : n === keys.length ? 'true' : 'mixed';
}
// 同一批结果的下钻和返回共用勾选。取消本次全选时保留其他检索已选的同一文件。
// A discarded history entry still contributes to the cumulative tray. Collapse
// abandoned batches into one set without retaining unbounded navigation state.
const archivedPicks = new Set();
function archiveBatch(batch) {
  if (batch !== st.batch && !st.history.some(h => h.batch === batch))
    for (const key of batch) archivedPicks.add(key);
}
function selectionBatches() {
  return new Set([archivedPicks, st.batch, ...st.history.map((state) => state.batch)]);
}
function selChange(keys, add) {
  const others = add ? [] : [...selectionBatches()].filter((batch) => batch !== st.batch && batch.size);
  for (const k of keys) {
    if (add) {
      st.picked.add(k);
      st.batch.add(k);
    } else {
      st.batch.delete(k);
      if (!others.some((batch) => batch.has(k))) st.picked.delete(k);
    }
  }
}
function selTotals(keys = st.picked) {
  const files = new Set(),
    eps = new Set();
  let docs = 0,
    uses = 0;
  for (const k of keys) {
    const u = selUses.get(k),
      n = u ? u.node : nodes[k];
    if (u) {
      files.add(u.id);
      uses++;
    } else docs++;
    if (n.lv === 2) eps.add(n.key);
  }
  return { docs, uses, files: files.size, eps: eps.size, count: docs + files.size };
}
function check(x, big = false, owner = null, usage = '', zone = '') {
  const attrs =
    'data-pick="' +
    esc(x.id) +
    '" role="checkbox" aria-checked="false"' +
    (owner ? ' data-owner="' + esc(owner.key) + '"' : '') +
    (owner && usage ? ' data-usage="' + esc(usage) + '"' : '');
  return btn('pick:' + x.id, ic('Check', 13), zone || (big ? 'pickLarge' : 'markPick'), '选择', attrs);
}
function selLevel(n) {
  return check(n, false, null, '', 'dirPick');
}
function selIcon(state) {
  return state === 'mixed' ? '<i class="selDash"></i>' : ic('Check', 13);
}
function pickStatus() {
  const scope = resultScope();
  const action = $('#main [data-act="export"]');
  if (action) {
    const savedOnly = !scope.total && st.picked.size > 0;
    const count = savedOnly ? selTotals().count : scope.total;
    const label = savedOnly ? '查看累计清单' : scope.selected ? '导出已选' : st.searched ? '导出命中' : '导出全部';
    action.disabled = !count;
    action.title = savedOnly
      ? '本次没有结果，查看其他范围已勾选的项目'
      : !count
        ? '当前范围没有可导出的内容'
        : scope.selected
          ? '只导出本次在当前范围勾选的内容'
          : st.searched
            ? '未勾选，按当前分类平铺导出全部命中，包含未加载的结果'
            : '未勾选，导出当前范围的全部资料和素材，包含其他页的内容';
    action.innerHTML = ic(savedOnly ? 'ListChecks' : 'Download', 16) + label + ' (' + nf(count) + ')';
  }
  const bulk = $('#main [data-act="selHere"]');
  if (bulk) {
    const keys = selHere(),
      state = selState(keys, st.batch);
    bulk.disabled = !keys.length;
    bulk.setAttribute('aria-checked', state);
    bulk.innerHTML =
      '<i class="selBox">' +
      selIcon(state) +
      '</i>' +
      (state === 'true'
        ? '取消全选'
        : kindFor(st) === '全部'
          ? st.searched ? '全选当前命中' : '全选当前范围'
          : '全选' + kindFor(st) + (groups.includes(kindFor(st)) ? '资料' : ''));
    bulk.title = '只切换当前范围内的 ' + nf(scope.selected ? selTotals(keys).count : scope.total) +
      (st.searched ? ' 条命中，包含未加载的结果。' : ' 项，包含其他页的内容。');
  }
  for (const b of $$('[data-record]')) {
    const selected = st.batch.has(b.dataset.record);
    b.setAttribute('aria-pressed', selected);
    b.innerHTML = ic(selected ? 'Check' : 'Plus', 15) + (selected ? '已加入' : '加入清单');
  }
  for (const b of $$('[data-pick]')) {
    const x = records[b.dataset.pick],
      keys = selKeys(b),
      state = selState(keys, st.batch);
    if (pickStates.get(b) === state) continue;
    pickStates.set(b, state);
    const yes = state === 'true',
      some = state === 'mixed';
    // 其他版本可预览，只有当前分类内的文件才提供勾选。
    b.disabled = !keys.length;
    if (b.closest('.clipViewer')) b.hidden = !keys.length;
    b.classList.toggle('picked', yes || some);
    b.classList.toggle('partial', some);
    b.setAttribute('aria-checked', state);
    b.setAttribute('aria-pressed', state);
    const name = x.isNode ? pickName(x, b) : x.kind + ' ' + x.id;
    const title = x.isNode
      ? (yes ? '取消选择' : some ? '补选' : '选择') +
        name +
        (st.searched ? ' · 当前范围命中 ' : ' · 当前范围共 ') +
        nf(selTotals(keys).count) +
        ' 条'
      : (yes ? '取消选择 ' : '选择 ') + name;
    b.title = title;
    b.setAttribute('aria-label', title);
    if (b.classList.contains('filePick')) {
      b.innerHTML = ic(yes ? 'Check' : 'Plus', 15) + (yes ? '已加入' : '加入清单');
      b.setAttribute('aria-label', (yes ? '移出清单 ' : '加入清单 ') + name);
      continue;
    }
    const large = b.classList.contains('pickLarge');
    if (large) {
      if (x.demo && b.closest('.clipViewer') && vvFamily(x).length > 1) {
        b.innerHTML = ic(yes ? 'Check' : 'Plus', 15) + (yes ? '已选此版本' : '选择此版本');
        continue;
      }
      const caption = x.isNode ? (st.searched ? '命中项' : '本组') : '文件';
      if (!keys.length && x.isNode) {
        b.textContent = st.searched ? '无直接命中' : '暂无可选内容';
        continue;
      }
      b.innerHTML =
        (some ? selIcon(state) : ic(yes ? 'Check' : 'Plus', 15)) +
        (some ? '部分已选' : yes ? '已选' + caption : '选择' + caption);
    } else if (some || b.querySelector('.selDash')) b.innerHTML = selIcon(state);
  }
}
let selTimer;
function selToast(s) {
  const el = $('#notice');
  el.textContent = s;
  el.classList.add('show');
  clearTimeout(selTimer);
  selTimer = setTimeout(() => el.classList.remove('show'), 2800);
}
function togglePick(b) {
  const x = records[b.dataset.pick],
    keys = selKeys(b);
  const add = selState(keys, st.batch) !== 'true';
  selChange(keys, add);
  pickStatus();
  if (x.isNode && !modal.open) {
    selToast((add ? '已选中' : '已取消') + pickName(x, b) + ' 的 ' + nf(selTotals(keys).count) + (st.searched ? ' 条命中' : ' 项内容'));
  }
}
// 直接命中的剧、季、集各占一行。仅用于说明文件归属的父级保存在共享资料中。
function selectedData(keys = st.picked, scope = '已选清单') {
  const direct = new Map(),
    files = new Map(),
    info = new Map(),
    uses = [];
  // Walk small selections directly in catalog order, scan once for full exports.
  const order = keys.size < orderedKeys.length / 4
    ? [...keys].sort((a,b) => keyOrder.get(a) - keyOrder.get(b))
    : orderedKeys.filter(k => keys.has(k));
  for (const key of order) {
    const u = selUses.get(key), n = u ? u.node : nodes[key];
    if (!n) continue;
    if (u) {
      files.set(u.id, u);
      uses.push(u);
    } else direct.set(key, n);
    if (!info.has(n.key)) for (const p of family(n)) info.set(p.key, p);
  }
  return { direct, files, uses, nodes: info, docs: [...direct.values()], scope };
}
