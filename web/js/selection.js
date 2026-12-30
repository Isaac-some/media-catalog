'use strict';
const selUses = new Map(),
  selGroups = new Map(),
  selDirect = new Map(),
  selOpened = new Set();
const selKinds = ['整剧', '整季', '整集'];
for (const x of all) if (!x.isNode) for (const u of x.uses) selUses.set(expUseId(u), u);
for (const n of DATA.nodes) {
  const items = n.direct.flatMap((f) => f.uses.filter((u) => u.node === n).map(expUseId));
  selDirect.set(n.key, uniq(items));
}
function selBranch(n) {
  if (!selGroups.has(n.key))
    selGroups.set(n.key, [n.key, ...selDirect.get(n.key), ...n.children.flatMap(selBranch)]);
  return selGroups.get(n.key);
}
function selKeys(x, owner, usage) {
  if (x.isNode) return selBranch(x);
  const available = shownUses(x);
  // 集卡中的视频可在「集」分类下单独勾选，此时它并非当前分类的直接命中。
  const onScreen = available.length ? available : x.uses;
  return uniq(
    onScreen.filter((u) => (!owner || u.node.key === owner) && (!usage || u.kind === usage)).map(expUseId),
  );
}
function selHere() {
  return uniq(shownHits.flatMap((x) => (x.isNode ? [x.key] : activeUses(x).map(expUseId))));
}
function selCount(keys) {
  let hits = 0;
  for (const k of keys) if (st.picked.has(k)) hits++;
  return hits;
}
function selState(keys) {
  const n = selCount(keys);
  return !n ? 'false' : n === keys.length ? 'true' : 'mixed';
}
function selChange(keys, add) {
  for (const k of keys)
    if (add) st.picked.add(k);
    else st.picked.delete(k);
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
  const t = selTotals();
  const size = t.count;
  const trayControl = $('#tray');
  trayControl.innerHTML = ic('ListChecks', 18) + '<span>已选清单</span><b>' + nf(size) + '</b>';
  trayControl.title = '已选 ' + nf(t.docs) + ' 条资料、' + nf(t.files) + ' 份文件';
  const action = $('#main [data-act="export"]');
  if (action) {
    action.disabled = !size;
    action.title = size ? '核对已选范围和导出字段' : '请先勾选剧、季、集或文件';
    action.innerHTML = ic('Download', 16) + '导出已选' + (size ? ' (' + nf(size) + ')' : '');
  }
  const bulk = $('#main [data-act="selHere"]');
  if (bulk) {
    const keys = selHere(),
      state = selState(keys);
    bulk.setAttribute('aria-checked', state);
    bulk.innerHTML =
      '<i class="selBox">' +
      selIcon(state) +
      '</i>' +
      (state === 'true'
        ? '取消全选'
        : groups.includes(kindFor(st))
          ? '全选当前' + kindFor(st) + '资料'
          : '全选当前结果');
    bulk.title = '只切换当前分类里的 ' + nf(shownHits.length) + ' 条结果，包含未加载的结果。保留其他已选项。';
  }
  for (const b of $$('[data-record]')) {
    const selected = st.picked.has(b.dataset.record);
    b.setAttribute('aria-pressed', selected);
    b.innerHTML = ic(selected ? 'Check' : 'Plus', 15) + (selected ? '已加入' : '加入清单');
  }
  for (const b of $$('[data-pick]')) {
    const x = records[b.dataset.pick],
      keys = selKeys(x, b.dataset.owner, b.dataset.usage),
      state = selState(keys);
    const yes = state === 'true',
      some = state === 'mixed';
    b.disabled = !keys.length;
    b.classList.toggle('picked', yes || some);
    b.classList.toggle('partial', some);
    b.setAttribute('aria-checked', state);
    b.setAttribute('aria-pressed', state);
    const name = x.isNode ? full(x) : x.kind + ' ' + x.id;
    const title = x.isNode
      ? (yes ? '取消选择' : some ? '补选' : '选择') +
        name +
        ' · 包含本层资料和所有下级，共 ' +
        nf(x.deep.length) +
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
      const part = x.isNode ? selKinds[x.lv] : '文件';
      b.innerHTML =
        (some ? selIcon(state) : ic(yes ? 'Check' : 'Plus', 15)) +
        (yes
          ? x.isNode
            ? '已选' + part
            : '已选文件'
          : some
            ? '部分已选'
            : x.isNode
              ? '选' + part
              : '选择文件');
    } else b.innerHTML = selIcon(state);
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
    keys = selKeys(x, b.dataset.owner, b.dataset.usage);
  const add = selState(keys) !== 'true';
  if (x.lv === 2 && add && !modal.open) {
    const here = new Set(selHere());
    if (keys.some((key) => !st.picked.has(key) && !here.has(key))) return episodeConfirm(x);
  }
  selChange(keys, add);
  pickStatus();
  if (x.isNode && !modal.open) {
    const t = selTotals(keys),
      here = new Set(selHere()),
      extra = selTotals(keys.filter((k) => !here.has(k))).count;
    selToast(
      (add ? '已选' : '已取消') +
        selKinds[x.lv] +
        ' · ' +
        nf(t.docs) +
        ' 条资料、' +
        nf(t.files) +
        ' 份文件' +
        (add && extra ? '（含当前结果外的 ' + nf(extra) + ' 条）' : ''),
    );
  }
}
// 始终从清单构造本次下载。切换分类、检索、视图和返回不会改写选择。
function selectedData() {
  const direct = new Map(),
    files = new Map(),
    info = new Map(),
    uses = [],
    covered = new Set();
  // 保持原目录顺序。同一个文件的多个用途分别保留，原件只计一份。
  for (const w of works)
    for (const key of selBranch(w)) {
      if (!st.picked.has(key)) continue;
      const u = selUses.get(key),
        n = u ? u.node : nodes[key];
      if (u) {
        files.set(u.id, u);
        uses.push(u);
      } else direct.set(key, n);
      for (const p of family(n)) {
        info.set(p.key, p);
        if (u) covered.add(p.key);
      }
    }
  const lone = [...direct.values()].filter((n) => !covered.has(n.key));
  return { direct, files, uses, nodes: info, lone, picked: true };
}
function selTick(act, keys, title) {
  const state = selState(keys);
  return btn(
    act,
    '<i class="selBox">' + selIcon(state) + '</i>',
    'selTick',
    title,
    'role="checkbox" aria-checked="' + state + '"',
  );
}
// 仅在确认时写入清单。作用范围为打开弹窗时的正片用途，保留其他勾选。
