'use strict';
// An episode is a place to check individual files. Changing the inspection scope
// must not alter search criteria, matched counts, or selected uses.
function episodeItems(n, browse = st.episodeAll) {
  const entries = [];
  for (const file of n.direct) {
    const uses = (browse ? file.uses : activeUses(file)).filter((u) => u.node === n);
    if (uses.length) entries.push({ file, uses });
  }
  return entries;
}

function episodeCredit(n) {
  const evidence = (actorUnion() ? matchedActorNames(n) : st.actorNames).map((name) => {
    const lists = localCredits(n, name).map((r) => r[0]);
    if (!lists.length) return esc(name) + '未在本集名单中找到';
    return '<strong>' + esc(name) + '</strong> · ' + esc(lists.join('、'));
  });
  if (!evidence.length) {
    const names = shortNames(n.actors, 4);
    const guests = shortNames(n.guests, 2);
    if (names) evidence.push('演员　' + esc(names));
    if (guests) evidence.push('客串　' + esc(guests));
  }
  return evidence.length
    ? btn(
        'credits:' + n.key,
        ic('Users', 15) + '<span>' + evidence.join('　') + '</span>' + ic('ChevronRight', 14),
        'epEvidence',
        st.searched ? '查看本集名单与检索依据，名单不代表画面中出现了该演员' : '查看本集演员与客串名单',
      )
    : '';
}

function episodeIdentity(n, entries) {
  const title = levelName(n) + (n.name && !/^第\s*\d+\s*集$/.test(n.name) ? ' · ' + n.name : '');
  const meta = [
    n.date && n.date + ' 播出',
    n.min && n.min + ' 分钟',
    tm(n).单集类型,
    rating(n) && 'TMDB ' + rating(n),
  ].filter(Boolean);
  const director = shortNames(crewBy(n, '导演'), 2);
  if (director) meta.push('导演 ' + director);
  const playable = entries.map((r) => r.file).filter(canPlay);
  const lead = mainFilm(playable) || trailer(playable) || playable[0];
  const art = n.cover || !lead || localFeature(lead) ? artTile(n) : media(lead.id) || artTile(n);
  const thumb = lead
    ? btn(
        'watch:' + lead.id,
        art +
          '<span class="film">' +
          ic('Play', 19) +
          '</span><small>' +
          esc([lead.kind, lead.quality].filter(Boolean).join(' ')) +
          (isDemoPreview(lead) ? ' · ' + demoLabel(lead) : '预览') +
          '</small>',
        'reviewPlay',
        localFeature(lead) ? previewTitle(lead) : (isDemoPreview(lead) ? '播放演示 ' : '预览 ') + full(n) + ' ' + vvSpec(lead),
      )
    : art;
  return (
    '<section class="episodeIntro"><div class="reviewPoster">' +
    thumb +
    '</div><div class="reviewInfo">' +
    '<div class="reviewTitle">' +
    levelHeading(n, title) +
    btn('detail:' + n.key, ic('BookOpen', 15) + '单集资料', 'textBtn') +
    '</div>' +
    '<div class="reviewMeta">' +
    meta.map((x) => '<span>' + esc(x) + '</span>').join('') +
    '</div>' +
    levelIntro(n, n.desc) +
    episodeCredit(n) +
    localWorkLink(n) +
    '</div></section>'
  );
}

function fileAction(file, n, kind) {
  return btn(
    'pick:' + file.id,
    '',
    'filePick',
    '',
    'data-pick="' +
      esc(file.id) +
      '" data-owner="' +
      esc(n.key) +
      '" data-usage="' +
      esc(kind) +
      '" aria-pressed="false"',
  );
}
function videoLine(file, n, usage) {
  const onlyDemo = !localCatalog && !file.sampleSpec;
  const specs = onlyDemo
    ? [localFeature(file) ? '规格暂缺' : '5 秒演示片']
    : [file.quality, file.edition, file.fmt?.toUpperCase()].filter(Boolean);
  const note = st.episodeAll && shownHits.includes(file)
    ? '<small class="reviewMatch">' + (st.searched ? '命中' : '当前分类') + '</small>' : '';
  const meta = [
    !onlyDemo && file.w && file.h && spec(file) + ' px',
    !onlyDemo && file.bytes && fsz(file.bytes),
    file.id,
  ].filter(Boolean);
  const previewLabel = localFeature(file) ? demoLabel(file) : isDemoPreview(file) ? '播放演示' : '预览';
  const preview = canPlay(file)
    ? btn('watch:' + file.id, ic('CirclePlay', 16) + previewLabel, 'textBtn',
        (localFeature(file) ? previewTitle(file) : previewLabel) + ' ' + file.id)
    : '<span class="noPreview">无预览</span>';
  return (
    '<div class="resourceLine" data-asset="' +
    esc(file.id) +
    '"><div class="resourceType">' +
    ic(usage.kind === '正片' ? 'Video' : 'Clapperboard', 18) +
    esc(usage.kind) +
    note +
    '</div>' +
    '<div class="resourceSpec"><b>' +
    esc(specs.join(' · ') || '规格暂缺') +
    '</b><span>' +
    esc(meta.join('　')) +
    '</span></div>' +
    preview +
    fileAction(file, n, usage.kind) +
    '</div>'
  );
}

function episodePanel(n) {
  const entries = episodeItems(n);
  const hasRecord = st.episodeAll || shownHits.includes(n);
  const hits = shownHits.length,
    total = n.direct.length + 1;
  const videos = entries.filter((r) => r.file.demo);
  const images = entries.filter((r) => !r.file.demo);
  // 同一原件可能有两个用途，原件数相等时仍需要区分命中用途。
  const inventory =
    total > hits ||
    st.episodeAll ||
    entries.some(({ file, uses }) => file.uses.filter((u) => u.node === n).length > uses.length);
  const title = inventory
    ? '<div class="reviewScope" role="group" aria-label="本集展示范围">' +
      btn('epScope:hits', (st.searched ? '检索命中' : '当前分类') + ' <b>' + hits + '</b>', '', '', 'aria-pressed="' + !st.episodeAll + '"') +
      btn('epScope:all', '本集全部 <b>' + total + '</b>', '', '', 'aria-pressed="' + st.episodeAll + '"') +
      '</div>'
    : '<h2>本集资源 <small>' + total + ' 项</small></h2>';
  const tools =
    (!st.episodeAll && hits > 1
      ? btn('selHere', '全选当前结果', 'selHere', '', 'role="checkbox" aria-checked="false"')
      : '') +
    btn('filter', ic('SlidersHorizontal', 15) + '筛选', 'filterBtn') +
    (inventory ? btn('epWhole:' + n.key, '选择整集…', 'filterBtn', '查看整集范围后再决定是否加入') : '') +
    btn('export', ic('Download', 15) + '导出已选', 'filterBtn selDownload', '', 'disabled');
  let content = '';
  if (st.episodeAll)
    content += st.searched
      ? '<p class="scopeNotice">正在查看本集全部资料和文件，包含检索条件外的内容。未勾选时只导出检索命中。</p>'
      : '<p class="scopeNotice">正在查看本集全部资料和文件。未勾选时只导出原分类的内容。</p>';
  if (videos.length) {
    const lines = videos
      .flatMap(({ file, uses }) => uses.map((usage) => ({ file, usage })))
      .sort((a, b) => displayKinds.indexOf(a.usage.kind) - displayKinds.indexOf(b.usage.kind));
    content +=
      '<div class="resourceRows">' +
      lines.map(({ file, usage }) => videoLine(file, n, usage)).join('') +
      '</div>';
  }
  if (images.length) {
    const kinds = uniq(images.flatMap((r) => r.uses.map((u) => u.kind)));
    for (const kind of kinds) {
      const list = images.filter((r) => r.uses.some((u) => u.kind === kind));
      content +=
        '<section class="reviewImages">' +
        groupHead(kind, list.length + ' 张') +
        '<div class="grid ' +
        (['海报', '人物照'].includes(kind) ? 'port' : 'land') +
        '">' +
        list.map(({ file }) => card(file, kind, n)).join('') +
        '</div></section>';
    }
  }
  if (hasRecord)
    content +=
      '<div class="resourceLine recordLine">' +
      '<div class="resourceType">' +
      ic('FileText', 17) +
      '集资料</div><div class="resourceSpec"><b>' +
      esc(n.name || label(n)) +
      '</b></div>' +
      btn('detail:' + n.key, '查看资料', 'textBtn') +
      btn('epMeta:' + n.key, '', 'filePick', '', 'data-record="' + n.key + '"') +
      '</div>';
  if (!entries.length && !hasRecord) {
    const requested = [...st.qualities, ...st.editions, st.fmt?.toUpperCase(), ...st.formats]
      .filter(Boolean)
      .join(' / ');
    const other = uniq(
      n.direct
        .filter((x) => x.kind === '正片')
        .map((x) => x.quality)
        .filter(Boolean),
    );
    const reason =
      st.qualities.length && !st.qualities.some((q) => other.includes(q)) && other.length
        ? '本集收录的正片清晰度为 ' + esc(other.join('、')) + '。'
        : emptyReason(n.deep);
    content +=
      '<div class="reviewEmpty">' +
      ic('FileSearch', 29) +
      '<h3>本集没有符合条件的' +
      esc(requested ? ' ' + requested + ' 文件' : '结果') +
      '</h3><p>' +
      reason +
      '</p>' +
      (verActive(st) || st.fmt || st.formats.length ? btn('epRelax', '移除版本和格式条件', 'soft') : '') +
      btn('epScope:all', '查看本集全部', 'textBtn') +
      '</div>';
  }
  return (
    episodeIdentity(n, entries) +
    '<section class="reviewBody"><div class="reviewHead">' +
    title +
    '<div class="reviewTools">' +
    tools +
    '</div></div>' +
    content +
    '</section>'
  );
}

function episodeConfirm(n) {
  const keys = selBranch(n),
    all = selState(keys, st.batch) === 'true';
  const current = new Set(selHere());
  const pending = keys.filter((k) => st.batch.has(k) === all);
  const outside = selTotals(pending.filter((k) => !current.has(k))).count;
  const stats = selTotals(keys);
  const lines = [
    '集资料 1 条',
    ...uniq(n.direct.flatMap((f) => f.uses.filter((u) => u.node === n).map((u) => u.kind))).map(
      (kind) =>
        kind +
        ' ' +
        n.direct.filter((x) => x.uses.some((u) => u.node === n && u.kind === kind)).length +
        ' 份',
    ),
  ];
  const action = all ? '移出' : '加入';
  openPanel(
    'pop episodeConfirm',
    head(action + '整集') +
      '<div class="mBody"><h3>' +
      esc(full(n)) +
      '</h3><p>' +
      esc(lines.join('　')) +
      '</p><p>整集共 ' +
      stats.count +
      ' 项。这次会' +
      action +
      ' ' +
      selTotals(pending).count +
      ' 项。' +
      (outside ? '<strong>其中 ' + outside + (st.searched ? ' 项在检索结果之外。' : ' 项在当前分类之外。') + '</strong>' : '') +
      '</p></div><div class="mFoot">' +
      btn('close', '取消', 'soft') +
      btn('epApply:' + n.key, '确认' + action, 'primary') +
      '</div>',
  );
}
function episodeCommand(a, key) {
  const n = nodes[key];
  if (a === 'epWhole') return episodeConfirm(n);
  if (a === 'epApply') {
    const keys = selBranch(n);
    const adding = selState(keys, st.batch) !== 'true';
    selChange(keys, adding);
    closePanel();
    if (adding && st.node === n && keys.some((k) => !resultKeys.has(k))) {
      st.episodeAll = true;
      return render(main.scrollTop);
    }
    return pickStatus();
  }
  if (a === 'epMeta') {
    selChange([key], !st.batch.has(key));
    return pickStatus();
  }
  if (a === 'epRelax') {
    save();
    Object.assign(st, {
      raw: null,
      qualities: [],
      editions: [],
      complete: false,
      fmt: '',
      formats: [],
      episodeAll: false,
    });
    return render();
  }
  if (a === 'epScope') {
    st.episodeAll = key === 'all';
    return render(main.scrollTop);
  }
}
