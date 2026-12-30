'use strict';
function selFileGroup(n, kind, keys) {
  const id = n.key + '~' + kind,
    open = selOpened.has(id),
    many = keys.length > 1;
  const total = selCount(keys);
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
    branch = selBranch(n),
    selected = branch.filter((k) => st.picked.has(k)),
    s = selTotals(selected);
  const open = selOpened.has(key),
    complete = selected.length === branch.length;
  const hint = complete ? '已选' + selKinds[n.lv] : !selected.length ? '未选' : '部分已选';
  const note = (s.eps && n.lv < 2 ? s.eps + ' 集 · ' : '') + s.docs + ' 条资料 · ' + s.files + ' 份文件';
  const row =
    '<div class="selRow">' +
    selTick('selTree:' + key, branch, '选择' + full(n) + '及全部下级') +
    btn(
      'selOpen:' + key,
      ic(open ? 'ChevronDown' : 'ChevronRight', 16) +
        '<span><b>' +
        esc(label(n)) +
        '</b><small>' +
        note +
        '</small></span>',
      'selFold',
      '展开或收起' + full(n),
      'aria-expanded="' + open + '"',
    ) +
    '<span class="selFlag">' +
    hint +
    '</span>' +
    (selected.length ? btn('selRemove:' + key, ic('X', 15), 'iBtn', '移出' + full(n) + '及下级') : '') +
    '</div>';
  let body = '';
  if (open) {
    const kinds = new Map();
    for (const k of selDirect.get(key)) {
      const u = selUses.get(k);
      if (!kinds.has(u.kind)) kinds.set(u.kind, []);
      kinds.get(u.kind).push(k);
    }
    const own =
      '<div class="selLeaf">' +
      selTick('selMeta:' + key, [key], '选择' + label(n) + '本层资料') +
      '<span>' +
      ['本剧资料', '本季资料', '本集资料'][n.lv] +
      '</span>' +
      (branch.length > 1
        ? btn('selOnly:' + key, '只留本层资料', 'textBtn', '只保留' + full(n) + '的资料，取消其所有下级')
        : '') +
      '</div>';
    body =
      '<div class="selIndent">' +
      own +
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
    body +
    '</section>'
  );
}
function tray(pos = 0) {
  document.querySelector('#notice').classList.remove('show');
  const d = selectedData(),
    lineCount = d.uses.length + d.lone.length;
  expOpen = d;
  const entries = works.filter((w) => selCount(selBranch(w)));
  if (!entries.length) {
    openPanel(
      'drawer selDrawer',
      head('已选清单') +
        '<div class="mBody"><div class="empty">' +
        ic('ListChecks', 34) +
        '<h2>还未选择内容</h2><p>在左侧目录或卡片上勾选剧、季、集或单个文件。可跨剧多选，选中上级会一并选中全部下级。</p>' +
        btn('close', '去选择', 'primary') +
        '</div></div>',
    );
    return;
  }
  const top =
    '<div class="selTop"><strong>' +
    entries.length +
    ' 部剧 · ' +
    nf(d.direct.size) +
    ' 条资料 · ' +
    nf(d.files.size) +
    ' 份文件</strong>' +
    btn('expClear', '清空清单', 'textBtn') +
    '</div>';
  const here = new Set(selHere()),
    outside = [...st.picked].filter((k) => !here.has(k));
  const hint =
    '<p class="selGuide">点剧名可展开调整。选整剧、整季或整集时，库内全部下级都会选中。文件会附带所属剧、季、集的资料。</p>' +
    (outside.length
      ? '<div class="selAlert">' +
        ic('Info', 15) +
        '<span>有 ' +
        nf(selTotals(outside).count) +
        ' 条已选内容不在当前结果中，导出时仍会保留。</span></div>'
      : '');
  const list = entries.map(selNode).join('');
  const count =
    '<div class="selTotal"><b>CSV 共 ' +
    nf(lineCount) +
    ' 行</b><span>' +
    nf(d.uses.length) +
    ' 条用途 · ' +
    nf(d.lone.length) +
    ' 条独立资料</span></div>';
  const note =
    (d.uses.length ? '每项用途一行，未关联文件的资料单列。' : '每条资料单独一行。') +
    '两份清单均不含原件。' +
    (fldChosen(d).includes('TOS 地址')
      ? localCatalog ? '未提供原件地址的文件，该列留空。' : '视频仅提供示例 TOS 地址。'
      : '');
  const disabled = lineCount && fieldsReady(d) ? '' : 'disabled';
  const actions =
    '<div class="selDownloads">' +
    btn('expJson', '伴随 JSON', 'soft', '', disabled) +
    btn('expCsv', ic('Download', 16) + '下载 CSV', 'primary', '', disabled) +
    '</div>';
  openPanel(
    'drawer selDrawer',
    head('已选清单') +
      '<div class="mBody">' +
      top +
      hint +
      vbTrayLink(d) +
      list +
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
}
function selectionAction(a, p) {
  if (a === 'selHere') {
    const keys = selHere(),
      on = selState(keys) !== 'true';
    selChange(keys, on);
    pickStatus();
    selToast((on ? '已选中' : '已取消') + '当前结果 ' + nf(shownHits.length) + ' 条');
    return;
  }
  if (a === 'expCsv' || a === 'expJson') {
    const d = selectedData();
    if (!expOpen || !st.picked.size || !fieldsReady(d)) return;
    const csv = a === 'expCsv',
      link = document.createElement('a');
    const blob = new Blob([fieldDownload(d, csv)], {
      type: csv ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
    });
    link.href = URL.createObjectURL(blob);
    link.download = '影视资源库-已选清单' + (csv ? '-明细.csv' : '-伴随.json');
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    return;
  }
  const pos = $('.selDrawer .mBody')?.scrollTop || 0;
  if (a === 'selOpen') selOpened.has(p) ? selOpened.delete(p) : selOpened.add(p);
  else if (a === 'expClear') {
    st.picked.clear();
    selOpened.clear();
  } else {
    const [id, k, usage] = (p || '').split('~'),
      n = nodes[id];
    if (!n) return;
    const keys =
      a === 'selMeta'
        ? [id]
        : a === 'selUse'
          ? [expUseId({ node: n, id: k, kind: usage })]
          : a === 'selFiles'
            ? selDirect.get(id).filter((key) => selUses.get(key).kind === k)
            : selBranch(n);
    selChange(keys, !['selRemove', 'selOnly'].includes(a) && selState(keys) !== 'true');
    if (a === 'selOnly') st.picked.add(id);
  }
  tray(pos);
}

// 导出字段只决定列与资料属性，不变更清单里的资源和用途。
