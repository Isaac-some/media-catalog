'use strict';
function selTick(act, keys, title) {
  const state = selState(keys, exportDraft.keys);
  return btn(
    act,
    '<i class="selBox">' + selIcon(state) + '</i>',
    'selTick',
    title,
    'role="checkbox" aria-checked="' + state + '"',
  );
}

function selFileGroup(n, kind, keys) {
  const id = n.key + '~' + kind,
    open = selOpened.has(id),
    many = keys.length > 1;
  const total = selCount(keys, exportDraft.keys);
  const check = selTick('selFiles:' + id, keys, '选择' + label(n) + '的全部' + kind);
  const title = btn(
    'selOpen:' + id,
    ic(open ? 'ChevronDown' : 'ChevronRight', 15) +
      esc(kind) +
      '<small>' +
      total +
      ' / ' +
      keys.length +
      ' 份</small>',
    'selFold',
  );
  const item = (k) => {
    const u = selUses.get(k);
    return (
      '<div class="selLeaf">' +
      selTick('selUse:' + u.node.key + '~' + u.id + '~' + u.kind, [k], '选择' + u.kind + ' ' + u.id) +
      '<span>' +
      esc(u.kind + ' · ' + u.id) +
      '</span><small>' +
      esc(
        u.kind === '正片'
          ? vbSpec(u) || '版本待核'
          : [u.person, u.fmt?.toUpperCase(), u.w ? u.w + ' × ' + u.h : ''].filter(Boolean).join(' · '),
      ) +
      '</small></div>'
    );
  };
  if (!many) return item(keys[0]);
  return (
    '<div class="selLeaf">' +
    check +
    title +
    '</div>' +
    (open ? '<div class="selIndent">' + keys.map(item).join('') + '</div>' : '')
  );
}
function selNode(n) {
  const key = n.key,
    branch = draftBranch(n),
    selected = branch.filter((k) => exportDraft.keys.has(k)),
    s = selTotals(selected);
  if (!branch.length) return '';
  const open = selOpened.has(key),
    complete = selected.length === branch.length;
  const entire = complete && branch.length === selBranch(n).length;
  const hint = !selected.length ? '未选' : !complete ? '部分已选' : entire ? '已选' + (isMovie(n) ? '全片' : selKinds[n.lv]) : '已选';
  const note =
    (s.eps && n.lv < 2 ? episodeRange(selected) + ' · ' : '') + s.docs + ' 条资料 · ' + s.files + ' 份文件';
  const toggle =
    n.lv === 0 && exportDraft.expanded.has(key)
      ? btn('selRestore:' + key, '恢复默认', 'textBtn', '恢复《' + n.name + '》扩大前的选项')
      : n.lv === 0 && selected.length && branch.length < selBranch(n).length
        ? btn('selExpand:' + key, isMovie(n) ? '扩大到全片' : '扩大到全剧', 'textBtn', '查看包含《' + n.name + '》全部资料和文件后的数量')
        : '';
  const row =
    '<div class="selRow">' +
    selTick('selTree:' + key, branch, '选择' + full(n) + '在清单中的全部项目') +
    btn(
      'selOpen:' + key,
      ic(open ? 'ChevronDown' : 'ChevronRight', 16) +
        '<span><b>' +
        esc(directoryName(n)) +
        '</b><small>' +
        note +
        '</small></span>',
      'selFold',
      '展开或收起' + full(n),
      'aria-expanded="' + open + '"',
    ) +
    (toggle || '<span class="selFlag">' + hint + '</span>') +
    (selected.length && exportDraft.cumulative
      ? btn('selRemove:' + key, ic('X', 15), 'iBtn', '移出' + full(n) + '及下级')
      : '') +
    '</div>';
  let body = '';
  if (open) {
    const kinds = new Map();
    for (const k of selDirect.get(key)) {
      if (!branch.includes(k)) continue;
      const u = selUses.get(k);
      if (!kinds.has(u.kind)) kinds.set(u.kind, []);
      kinds.get(u.kind).push(k);
    }
    const own =
      '<div class="selLeaf">' +
      selTick('selMeta:' + key, [key], '选择' + label(n) + '本层资料') +
      '<span>' +
      (isMovie(n) ? '电影资料' : ['本剧资料', '本季资料', '本集资料'][n.lv]) +
      '</span>' +
      (branch.length > 1
        ? btn('selOnly:' + key, '只留本层资料', 'textBtn', '只保留' + full(n) + '的资料，取消其所有下级')
        : '') +
      '</div>';
    body =
      '<div class="selIndent">' +
      (branch.includes(key) ? own : '') +
      [...kinds].map(([kind, keys]) => selFileGroup(n, kind, keys)).join('') +
      n.children.map(selNode).join('') +
      '</div>';
  }
  return (
    '<section class="selNode lv' +
    n.lv +
    (selected.length ? '' : ' unchecked') +
    '">' +
    row +
    (n.lv === 0 ? scopePrompt(n, selected) : '') +
    body +
    '</section>'
  );
}
// 点击结果页导出时，冻结当时的范围。调整导出明细、扩大到全剧、选字段均不代替用户勾选。
let exportDraft;
function resultExport() {
  const { keys, selected } = resultScope();
  if (!keys.size) return st.picked.size ? tray() : undefined;
  startExport(keys, selected ? '本次已选' : st.searched ? '命中清单' : '当前范围', false);
}
// 在同一个导出窗口里核对不同范围。只有主动切换才能导出历史勾选。
function switchExportScope(cumulative) {
  const previous = exportDraft;
  if (previous.cumulative === cumulative) return;
  if (previous.other) {
    selOpened.clear();
    exportDraft = previous.other;
    drawExport();
  } else {
    if (cumulative) tray();
    else resultExport();
    // 管理清单时如果改过实际勾选，原来的本次范围需重新计算。
    if (previous.changed) return;
    previous.other = exportDraft;
    exportDraft.other = previous;
  }
}
function exportScopePicker() {
  const { cumulative, base } = exportDraft;
  const current = resultScope();
  if (!current.total || (!cumulative && !st.picked.size)) return '';
  const all = cumulative ? base : st.picked;
  const combined = !current.selected || all.size > current.keys.size;
  return '<div class="exportScope" role="group" aria-label="导出范围">' +
    btn('thisExport', current.selected ? '本次已选' : st.searched ? '本次命中' : '当前范围',
      '', '', 'aria-pressed="' + !cumulative + '"') +
    btn('tray', combined ? '累计清单 (' + nf(selTotals(all).count) + ')' : '管理勾选',
      '', '', 'aria-pressed="' + cumulative + '"') + '</div>';
}
function tray() {
  startExport(st.picked, resultSelection().size < st.picked.size ? '累计清单' : '已选清单', true);
}
function startExport(keys, scope, cumulative, fields = fldSaved) {
  selOpened.clear();
  exportDraft = {
    base: new Set(keys),
    keys: new Set(keys),
    scope,
    cumulative,
    fields,
    expanded: new Map(),
    pending: '',
  };
  if (cumulative) {
    // 从累计清单删除或撤销时，同步相应检索的勾选，不让旧项目出现在新检索中。
    exportDraft.batches = [...selectionBatches()].map((batch) => [batch, new Set(batch)]);
  }
  drawExport();
}
function draftBranch(n) {
  const branch = selBranch(n);
  return exportDraft.expanded.has(n.show.key) ? branch : branch.filter((k) => exportDraft.base.has(k));
}
function episodeRange(keys) {
  const episodes = uniq(keys.map((k) => selUses.get(k)?.node || nodes[k]).filter((e) => e.lv === 2));
  const range = seriesRanges(episodes);
  return range.length <= 22 ? esc(range) : nf(episodes.length) + ' 集';
}
function scopePrompt(n, selected) {
  if (exportDraft.pending === n.key) {
    const before = selTotals(selected),
      after = selTotals(selBranch(n));
    return (
      '<div class="scopeExpand"><b>包含《' +
      esc(n.name) +
      '》的全部资料和文件？</b>' +
      '<p>将增加 ' +
      (isMovie(n) ? '' : nf(after.eps - before.eps) + ' 集，新增 ') +
      nf(after.docs - before.docs) +
      ' 条资料和 ' +
      nf(after.files - before.files) +
      ' 份文件。只扩大这部作品的导出范围，不会自动勾选新字段。</p>' +
      '<div>' +
      btn('selCancel', '取消', 'soft') +
      btn('selConfirm:' + n.key, '确认扩大', 'primary') +
      '</div></div>'
    );
  }
  if (!exportDraft.expanded.has(n.key)) return '';
  const original = selected.filter((k) => exportDraft.base.has(k));
  const added = selTotals(selected).count - selTotals(original).count;
  return (
    '<div class="scopeAdded">已展开全部内容供选择' +
    (added ? '，本次另含原清单外的 ' + nf(added) + ' 项' : '') +
    '</div>'
  );
}
function drawExport(pos = 0) {
  $('#notice').classList.remove('show');
  const { keys, scope, cumulative, base, pending } = exportDraft;
  const d = selectedData(keys, scope + (exportDraft.expanded.size ? '（含手动扩大的剧目）' : '')),
    lineCount = d.uses.length + d.docs.length;
  // 范围变窄时去掉不再适用的列。扩大时即便有了视频，也不能从上次导出补选地址。
  d.fields = exportDraft.fields = new Set(fldChosen(d, exportDraft.fields));
  expOpen = d;
  const entries = works.filter((w) => selCount(selBranch(w), base));
  if (actorMode()) actorSort(entries);
  if (!entries.length) {
    openPanel(
      'drawer selDrawer',
      head(scope) +
        '<div class="mBody"><div class="empty">' +
        ic('ListChecks', 34) +
        '<h2>还未选择内容</h2><p>' +
        (st.searched ? '需要全部命中时，直接在结果页点「导出命中」。' : '需要当前范围的全部内容时，直接点「导出全部」。') +
        '只需要其中几项时，勾选后点「导出已选」。</p>' +
        btn('close', st.searched ? '返回结果' : '继续浏览', 'primary') +
        '</div></div>',
    );
    return;
  }
  const titleCount = entries.filter((w) => selCount(selBranch(w), keys)).length;
  const top =
    '<div class="selTop"><strong>' +
    nf(d.direct.size + d.files.size) +
    ' 项 · ' +
    titleCount +
    ' 部作品</strong>' +
    (cumulative
      ? btn('expClear', '清空清单', 'textBtn')
      : btn('selReset', '重置范围', 'textBtn', '恢复打开清单时的范围')) +
    '</div>';
  const hint =
    '<p class="selGuide">' +
    (cumulative
      ? '这里汇总历次勾选，取消项目会同步取消页面上的勾选。'
      : scope === '命中清单'
        ? '结果页未勾选，默认导出当前范围的全部命中。'
        : scope === '当前范围'
          ? '未勾选，默认导出当前范围的所有资料和素材，包含其他页的内容。'
          : '仅导出当前范围内的已选项目。此处调整只影响本次导出。') +
    '点作品名查看明细。' +
    (entries.some(w => draftBranch(w).length < selBranch(w).length) ? '只有确认扩大范围后，才会带出清单以外的资料和文件。' : '') +
    (entries.some(w => w.onlineVideos?.length) ? '预览片段可导出示例地址。「更多视频」中的链接仅供观看。' : '') + '</p>';
  let alert = '';
  if (cumulative) {
    const current = resultSelection();
    const outside = [...base].filter((k) => keys.has(k) && !current.has(k));
    if (outside.length)
      alert =
        '<div class="selAlert">' +
        ic('Info', 15) +
        '<span>含当前勾选以外的 ' +
        nf(selTotals(outside).count) +
        ' 项。</span></div>';
  }
  const count =
    '<div class="selTotal"><b>CSV 共 ' +
    nf(lineCount) +
    ' 行</b><span>' +
    nf(d.docs.length) +
    ' 条资料 · ' +
    nf(d.files.size) +
    ' 份文件' +
    (d.files.size !== d.uses.length ? ' · ' + nf(d.uses.length) + ' 条用途' : '') +
    '</span></div>';
  const note =
    (d.uses.length > d.files.size
      ? '资料每条一行。同一文件有多个用途或归属时分行列出，比项目数多 ' +
        nf(d.uses.length - d.files.size) +
        ' 行。'
      : '每条资料、每份文件各列一行。') +
    '两份清单均不含原件。' +
    (fldChosen(d).includes('TOS 地址')
      ? localCatalog
        ? '未提供原件地址的文件，该列留空。'
        : '视频仅提供示例 TOS 地址。'
      : '');
  const disabled = lineCount && fieldsReady(d) && !pending ? '' : 'disabled';
  const actions =
    '<div class="selDownloads">' +
    btn('expJson', '伴随 JSON', 'soft', '', disabled) +
    btn('expCsv', ic('Download', 16) + '下载 CSV', 'primary', '', disabled) +
    '</div>';
  openPanel(
    'drawer selDrawer',
    head(scope) +
      '<div class="mBody">' +
      exportScopePicker() +
      top +
      hint +
      alert +
      vbTrayLink(d) +
      entries.map(selNode).join('') +
      '</div><div class="mFoot">' +
      fieldLauncher(d) +
      count +
      '<p>' +
      note +
      '</p>' +
      actions +
      '</div>',
  );
  $('.selDrawer .mBody').scrollTop = pos;
  if (pending) $('.scopeExpand')?.scrollIntoView({ block: 'nearest' });
}
function changeDraft(keys, add) {
  const d = exportDraft;
  for (const k of keys) {
    if (add) d.keys.add(k);
    else d.keys.delete(k);
    // 累计清单的普通编辑仍同步到原勾选。临时扩大的剧目只改本次导出。
    const n = selUses.get(k)?.node || nodes[k];
    if (d.cumulative && !d.expanded.has(n.show.key)) {
      d.changed = true;
      d.other = null;
      if (add) st.picked.add(k);
      else st.picked.delete(k);
      for (const [batch, original] of d.batches) {
        if (!original.has(k)) continue;
        if (add) batch.add(k);
        else batch.delete(k);
      }
    }
  }
}
function selectionAction(a, p) {
  if (a === 'selHere') {
    const keys = selHere(),
      on = selState(keys, st.batch) !== 'true';
    selChange(keys, on);
    pickStatus();
    selToast((on ? '已选中' : '已取消') + (st.searched ? '当前命中 ' : '当前范围内的 ') + nf(selTotals(keys).count) + ' 条');
    return;
  }
  if (a === 'expCsv' || a === 'expJson') {
    const d = expOpen;
    if (!d || !exportDraft.keys.size || exportDraft.pending || !fieldsReady(d)) return;
    const csv = a === 'expCsv',
      link = document.createElement('a');
    const blob = new Blob([fieldDownload(d, csv)], {
      type: csv ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
    });
    link.href = URL.createObjectURL(blob);
    link.download = '影视资源库-' + d.scope + (csv ? '-明细.csv' : '-伴随.json');
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    return;
  }
  const pos = $('.selDrawer .mBody')?.scrollTop || 0;
  const d = exportDraft;
  if (a === 'selOpen') selOpened.has(p) ? selOpened.delete(p) : selOpened.add(p);
  else if (a === 'expClear') {
    st.picked.clear();
    for (const batch of selectionBatches()) batch.clear();
    return tray();
  } else if (a === 'selReset') return startExport(d.base, d.scope, d.cumulative, d.fields);
  else if (a === 'selExpand') d.pending = p;
  else if (a === 'selCancel') d.pending = '';
  else if (a === 'selConfirm' && p === d.pending) {
    const branch = selBranch(nodes[p]);
    d.expanded.set(
      p,
      branch.filter((k) => d.keys.has(k)),
    );
    changeDraft(branch, true);
    d.pending = '';
  } else if (a === 'selRestore') {
    changeDraft(selBranch(nodes[p]), false);
    changeDraft(d.expanded.get(p), true);
    d.expanded.delete(p);
  } else {
    const [id, k, usage] = (p || '').split('~'),
      n = nodes[id];
    if (!n) return;
    const branch = draftBranch(n);
    const keys =
      a === 'selMeta'
        ? [id]
        : a === 'selUse'
          ? [expUseId({ node: n, id: k, kind: usage })]
          : a === 'selFiles'
            ? branch.filter((key) => selUses.get(key)?.node === n && selUses.get(key).kind === k)
            : branch;
    changeDraft(keys, !['selRemove', 'selOnly'].includes(a) && selState(keys, d.keys) !== 'true');
    if (a === 'selOnly') changeDraft([id], true);
  }
  drawExport(pos);
}
