'use strict';
let vbSession = null;
function vbSpec(x) {
  return x.quality && x.edition && x.fmt ? [x.quality, x.edition, x.fmt.toUpperCase()].join(' · ') : '';
}
function vbTrayLink(d) {
  const films = d.uses.filter((u) => u.kind === '正片');
  if (!films.length) return '';
  return btn(
    'vbTray',
    ic('SlidersHorizontal', 16) +
      '<b>选择正片版本</b><span>' +
      nf(uniq(films.map((u) => u.node)).length) +
      ' 集 · ' +
      nf(uniq(films.map((u) => u.id)).length) +
      ' 份</span>' +
      ic('ChevronRight', 15),
    'vbLauncher',
  );
}
function vbGaps(episodes) {
  // 按剧季合并连续集号，避免混淆不同作品中的同名集。
  const grouped = new Map();
  for (const e of episodes) {
    if (e.lv !== 2) {
      grouped.set(e, []);
      continue;
    }
    if (!grouped.has(e.parent)) grouped.set(e.parent, []);
    grouped.get(e.parent).push(e.num);
  }
  return [...grouped]
    .map(([season, nums]) => {
      const ranges = [];
      for (const num of uniq(nums).sort((a, b) => a - b)) {
        const last = ranges.at(-1);
        if (last && last[1] + 1 === num) last[1] = num;
        else ranges.push([num, num]);
      }
      const text = ranges.map(([start, end]) => (start === end ? start : start + '–' + end)).join('、');
      return '<li>' + esc(full(season)) + (text ? '　 第 ' + esc(text) + ' 集' : '') + '</li>';
    })
    .join('');
}
function vbOpen(n = null, fromTray = false) {
  const direct = fromTray ? uniq(expOpen.uses.filter((u) => u.kind === '正片').map((u) => u.node)) : [];
  const pool = fromTray
    ? direct.flatMap((e) =>
        draftBranch(e)
          .map((k) => selUses.get(k))
          .filter((u) => u?.node === e),
      )
    : verCandidates(n);
  const films = [...new Map(pool.filter((x) => x.kind === '正片').map((x) => [expUseId(x), x])).values()];
  if (!films.length) {
    selToast('当前范围没有可选择的正片');
    return;
  }
  const owners = uniq(films.map((f) => f.node));
  const titles = uniq(owners.map((e) => e.show));
  const expected = fromTray ? direct : (n ? [n] : titles).flatMap((t) => verExpected(t));
  const episodes = uniq([...expected, ...owners]);
  const keys = films.map(expUseId),
    scopeNodes = new Set(episodes);
  const picks = fromTray ? exportDraft.keys : st.batch;
  const old = [...picks].filter((k) => {
    const u = selUses.get(k);
    return u?.kind === '正片' && scopeNodes.has(u.node);
  });
  const here = new Set(keys),
    inResult = old.filter((k) => here.has(k));
  const grouped = new Map();
  for (const x of films) {
    const spec = vbSpec(x);
    if (!spec) continue;
    if (!grouped.has(spec)) grouped.set(spec, []);
    grouped.get(spec).push(x);
  }
  const options = [...grouped].sort((a, b) => b[1].length - a[1].length);
  const selected =
    old.length && old.length !== keys.length
      ? options.find(
          ([, rows]) => rows.length === old.length && rows.every((x) => picks.has(expUseId(x))),
        )?.[0]
      : '';
  const allPicked = old.length > 0 && inResult.length === keys.length;
  const name = fromTray
    ? '已选正片 · ' + (titles.length === 1 ? titles[0].name : nf(titles.length) + ' 部剧')
    : n
      ? full(n)
      : titles.length === 1
        ? titles[0].name
        : '当前结果中的 ' + nf(titles.length) + ' 部剧';
  vbSession = {
    fromTray,
    scroll: $('.selDrawer .mBody')?.scrollTop || 0,
    films,
    keys,
    episodes,
    grouped,
    old,
  };
  const scope =
    '<details class="vbRange"><summary class="vbScope"><b>' +
    esc(name) +
    '</b><span>当前范围 ' +
    nf(episodes.length) +
    ' 集</span><small>查看集号 ' +
    ic('ChevronDown', 14) +
    '</small></summary><ul>' +
    vbGaps(episodes) +
    '</ul></details>';
  const note = fromTray
    ? '只在本次清单内调整正片版本。已选资料、图片和预告片等保持不变。'
    : '选择一种规格，统一用于当前范围内的集。缺少的集会列出，不会用其他规格补齐。';
  const partial = n && !fromTray && !verCoverage(n).known;
  const allLabel = fromTray ? '这些集在清单内的所有正片版本' : '符合当前检索条件的所有正片版本';
  const versions = options
    .map(([spec, rows]) => {
      const count = uniq(rows.map((x) => x.node)).length;
      return (
        '<label class="vbVersion"><input type="radio" name="vbVersion" value="' +
        esc(spec) +
        '"' +
        (spec === selected ? ' checked' : '') +
        '><span>' +
        esc(spec) +
        '</span><em' +
        (count < episodes.length ? ' class="vbPartial"' : '') +
        '>' +
        nf(count) +
        ' / ' +
        nf(episodes.length) +
        ' 集</em></label>'
      );
    })
    .join('');
  const body =
    scope +
    '<p class="vbNote">' +
    note +
    (partial ? ' 本批集数未核齐，以下只统计已收录的集。' : '') +
    '</p><div class="vbOptions">' +
    (versions ? '<div class="vbVersions">' + versions + '</div>' : '') +
    '<label class="vbMode"><input type="radio" name="vbVersion" value="all"' +
    (allPicked ? ' checked' : '') +
    '><span><b>全部版本</b><small>' +
    allLabel +
    '</small></span><em>' +
    nf(films.length) +
    ' 份</em></label></div>';
  const unknown = films.filter((x) => !vbSpec(x)).length;
  const info = unknown
    ? '<p class="vbNote">有 ' +
      nf(unknown) +
      ' 份正片的版本信息不完整，仅可通过「全部版本」或单独勾选取用。</p>'
    : '';
  const footer =
    '<div class="mFoot"><div id="vbSummary" aria-live="polite"></div>' +
    btn('vbCancel', '取消', 'soft') +
    btn('vbApply', '确认选择', 'primary') +
    '</div>';
  openPanel(
    'vbPanel',
    head('选择正片版本').replace('data-act="close"', 'data-act="vbCancel"') +
      '<div class="mBody">' +
      body +
      info +
      '<div id="vbGap"></div></div>' +
      footer,
  );
  $('.vbPanel .vbOptions').onchange = vbRefresh;
  vbRefresh();
}
function vbRefresh() {
  const b = vbSession;
  const spec = $('.vbPanel [name=vbVersion]:checked')?.value;
  const mode = !spec ? '' : spec === 'all' ? 'all' : 'uniform';
  const selected = mode === 'all' ? b.films : mode === 'uniform' && spec ? b.grouped.get(spec) : [];
  const covered = new Set(selected.map((x) => x.node));
  const missing = b.episodes.filter((n) => !covered.has(n));
  const keys = new Set(selected.map(expUseId));
  b.remove = mode === 'uniform' ? b.old.filter((k) => !keys.has(k)) : [];
  const removed = b.remove.length;
  b.chosen = [...keys];
  b.count = uniq(selected.map((x) => x.id)).length;
  const submit = $('.vbPanel [data-act=vbApply]');
  submit.disabled = !b.count;
  submit.textContent = b.count && missing.length ? '只选已有版本' : '确认选择';
  $('#vbSummary').textContent = b.count
    ? '选中 ' + nf(covered.size) + ' 集 · ' + nf(b.count) + ' 份正片'
    : mode
      ? '请选择统一规格'
      : '请选择正片版本';
  let detail = '';
  if (b.count && missing.length) {
    detail =
      '<details class="vbMissing" open><summary>' +
      nf(missing.length) +
      ' 集' +
      (mode === 'all' ? '没有符合条件的正片' : '缺少所选版本') +
      '</summary><ul>' +
      vbGaps(missing) +
      '</ul></details>';
  }
  if (b.count && removed) {
    const result = new Set(b.keys),
      outside = b.remove.filter((k) => !result.has(k)).length;
    detail +=
      '<p class="vbChange">确认后将取消已选的 ' +
      nf(removed) +
      ' 份其他正片版本' +
      (outside ? '，含当前筛选外的 ' + nf(outside) + ' 份' : '') +
      '。' +
      (missing.length ? '缺少所选版本的集不会保留其他版本。' : '') +
      '</p>';
  }
  $('#vbGap').innerHTML = detail;
}
function vbDismiss(apply = false) {
  const b = vbSession;
  if (!b || (apply && !b.chosen.length)) return;
  if (apply) {
    const change = b.fromTray ? changeDraft : selChange;
    change(b.remove, false);
    change(b.chosen, true);
  }
  vbSession = null;
  if (b.fromTray) drawExport(b.scroll);
  else {
    closePanel();
    if (apply) {
      pickStatus();
      selToast('已选 ' + nf(b.count) + ' 份正片，其他已选内容保持不变');
    }
  }
}
