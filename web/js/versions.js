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
      '<b>批量选择正片版本</b><span>' +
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
  const direct = fromTray
    ? uniq(
        selectedData()
          .uses.filter((u) => u.kind === '正片')
          .map((u) => u.node),
      )
    : [];
  const pool = fromTray ? direct.flatMap((e) => e.direct) : verCandidates(n);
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
  const old = [...st.picked].filter((k) => {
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
          ([, rows]) => rows.length === old.length && rows.every((x) => st.picked.has(expUseId(x))),
        )?.[0]
      : '';
  const mode = selected ? 'uniform' : !old.length || inResult.length === keys.length ? 'all' : '';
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
    '</b><span>共 ' +
    nf(episodes.length) +
    ' 集</span><small>查看集号 ' +
    ic('ChevronDown', 14) +
    '</small></summary><ul>' +
    vbGaps(episodes) +
    '</ul></details>';
  const note = fromTray
    ? '只调整已选正片所在的集，可改选库内其他版本。已选资料、图片和预告片等保持不变。'
    : '按当前检索条件选择正片。统一指定版本时，会移除这些集已选的其他正片版本。其他集和其他素材不受影响。';
  const allLabel = fromTray ? '这些集的所有正片版本' : '符合当前检索条件的所有正片版本';
  const option = (v, caption, detail, disabled = false) =>
    '<label class="vbMode"><input type="radio" name="vbMode" value="' +
    v +
    '"' +
    (mode === v ? ' checked' : '') +
    (disabled ? ' disabled' : '') +
    '><span><b>' +
    caption +
    '</b><small>' +
    detail +
    '</small></span>' +
    (v === 'all' ? '<em>' + nf(uniq(films.map((x) => x.id)).length) + ' 份</em>' : '') +
    '</label>';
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
    '</p><div class="vbOptions">' +
    option('all', '全部版本', allLabel) +
    option(
      'uniform',
      '统一指定版本',
      options.length ? '选定一种规格，缺少时不自动替换。' : '暂无可统一选择的规格。',
      !options.length,
    ) +
    (versions ? '<div class="vbVersions">' + versions + '</div>' : '') +
    '</div>';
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
    head('批量选择正片版本').replace('data-act="close"', 'data-act="vbCancel"') +
      '<div class="mBody">' +
      body +
      info +
      '<div id="vbGap"></div></div>' +
      footer,
  );
  const uniform = $('.vbPanel [name=vbMode][value=uniform]');
  $('.vbPanel .vbOptions').onchange = (event) => {
    if (event.target.name === 'vbVersion') uniform.checked = true;
    else if (!uniform.checked) {
      for (const r of $$('.vbPanel [name=vbVersion]')) r.checked = false;
    } else if (options.length === 1) $('.vbPanel [name=vbVersion]').checked = true;
    vbRefresh();
  };
  vbRefresh();
}
function vbRefresh() {
  const b = vbSession;
  const mode = $('.vbPanel [name=vbMode]:checked')?.value;
  const spec = $('.vbPanel [name=vbVersion]:checked')?.value;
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
      : '请选择处理方式';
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
    selChange(b.remove, false);
    selChange(b.chosen, true);
  }
  vbSession = null;
  if (b.fromTray) tray(b.scroll);
  else {
    closePanel();
    if (apply) {
      pickStatus();
      selToast('已选 ' + nf(b.count) + ' 份正片，其他已选内容保持不变');
    }
  }
}
