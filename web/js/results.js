'use strict';
function relatedGallery() {
  const kind = kindFor(st),
    count = related.length,
    who = esc(st.actorNames[0]),
    covers = ['海报', '人物照'].includes(kind);
  const units = new Set(related.flatMap((x) => shownUses(x).map((u) => u.node.show.key))).size;
  const note =
    '这些' +
    kind +
    '属于名单关联的 ' +
    units +
    ' 部作品，无法据此确认' +
    who +
    '出镜。需要哪张，请单独勾选后点「导出已选」。';
  return (
    '<section class="related"><div class="relatedIntro"><div><h2>关联剧目的' +
    kind +
    '<span>' +
    nf(count) +
    ' 张</span></h2><p>' +
    note +
    '</p></div>' +
    btn('stockView', '按剧查看' + ic('ChevronRight', 15), 'filterBtn') +
    '</div><div class="grid results ' +
    (covers ? 'port' : 'land') +
    '">' +
    related
      .slice(0, st.limit)
      .map((x) => card(x, kind))
      .join('') +
    '</div>' +
    (count > st.limit
      ? btn('more', '继续加载 · 还有 ' + (count - st.limit) + ' 张' + ic('ChevronDown', 14), 'moreBtn')
      : '') +
    '</section>'
  );
}
function emptyReason(total) {
  if (st.parseError) return esc(st.parseError);
  if (st.complete) return '没有符合整剧或整季要求的正片。取消完整性筛选即可查看部分达标的集。';
  if (st.sameEpisode) return '没有一集的名单同时包含这些演员并符合其余条件。可切换到同剧查看。';
  if (verActive(st)) return '没有同一份正片同时满足这些条件。不会用其他版本替代。';
  const kind = kindFor(st);
  if (
    (st.seasonNo != null || st.episodeNo != null) &&
    !works.some((w) => (!st.query || matchesWork(w)) && w.deep.some((n) => n.isNode && matchesPart(n, st)))
  )
    return '没有收录符合这些条件的季或集，可以移除季号或集号再查。';
  if (st.year && st.node && st.node.show.date.slice(0, 4) !== st.year)
    return (
      '《' + esc(st.node.show.name) + '》首播于 ' + st.node.show.date.slice(0, 4) + ' 年，与所选年份不符。'
    );
  if (actorMode() && !rosterList.length)
    return '没有同时符合这些条件的演员名单记录。请检查剧名、年份或同剧演员。';
  if (vids.includes(kind) && !st.width && !st.height && !st.fmt)
    return '当前范围没有命中的' + kind + '，可以切回「全部」查看已有资料和素材。';
  if (st.fileId) return '原件 ' + esc(st.fileId) + ' 不符合其他条件，请核对用途、归属或尺寸。';
  if (st.width || st.height || st.fmt)
    return '当前范围没有同时符合类型、尺寸和格式要求的素材。可以移除一项条件再试。';
  if (actorMode() && !st.inventory)
    return kind === '人物照'
      ? '没有标注这位演员编号的人物照。'
      : '名单关联的剧目中，没有符合本次条件的直接命中。可放宽演员范围进行对照。';
  return '当前范围内有 ' + nf(total.length) + ' 条资料和素材，可调整条件或查看其他剧集。';
}
function groupHead(t, v, a = '') {
  return (
    '<div class="sectionTitle"><h2>' +
    esc(t) +
    '</h2><span>' +
    v +
    '</span><div class="sp"></div>' +
    a +
    '</div>'
  );
}
function grouped(matched, n) {
  if (!n)
    return (
      (!localCatalog && onCatalogHome() ? '' : groupHead(
        '关联作品',
        actorMode() && rosterList.length === matched.length ? '' : matched.length + ' 部',
      )) +
      '<div class="shows">' +
      matched.map(showCard).join('') +
      '</div>' +
      foot()
    );
  let s = '',
    direct = shownHits.filter((x) => !x.isNode && activeUses(x).some((u) => u.node === n));
  if (!st.direct && matched.length) s += childGroups(n, matched);
  if (direct.length && n.lv < 2)
    s += groupHead(isMovie(n) ? '电影素材' : n.lv === 0 ? '整剧直属' : '本季直属', direct.length + ' 份素材');
  for (let k of displayKinds.filter(k => k !== '全部' && !groups.includes(k))) {
    let a = direct.filter((x) => activeUses(x).some((u) => u.kind === k && u.node === n));
    if (!a.length) continue;
    const portrait = n.lv !== 2 && ['海报', '人物照'].includes(k),
      lim = portrait ? 6 : 4,
      more = a.length > lim ? btn('directKind:' + k, '查看全部' + ic('ChevronRight', 13), 'textBtn') : '';
    s +=
      '<section class="assetGroup ' +
      (n.lv === 2 && a.length > 3 ? 'maxrow' : '') +
      '">' +
      groupHead(k, a.length + (vids.includes(k) ? ' 条' : ' 张'), more) +
      '<div class="grid ' +
      (portrait ? 'port' : 'land') +
      '">' +
      a
        .slice(0, lim)
        .map((x) => card(x, k, n))
        .join('') +
      '</div></section>';
  }
  return s + foot();
}
function foot() {
  return (
    '<div class="footNote">' +
    ic('Info', 15) +
    '<span>「全部」合并统计资料、图片和视频，按原件去重。同一原件有多种用途或归属时，各分类及各剧数量相加可能大于总数。</span></div>'
  );
}
function card(x, k = '', n = null) {
  if (x.demo) return demoCard(x);
  if (x.isNode && x.lv === 2) return episodeTile(x, true);
  const r = x.isNode,
    uses = r ? [] : shownUses(x),
    u = r ? null : uses.find((i) => (!n || i.node === n) && (!k || i.kind === k)) || uses[0] || x.uses[0];
  const title = r
    ? label(x)
    : x.person || (u.kind === '正片' && x.quality ? x.quality : u.kind + ' · ' + x.id);
  const subtitle = r ? (x.lv ? full(x.parent) : isMovie(x) ? '电影资料' : '整剧资料') : full(u.node);
  const video = isVideo(x),
    image = x.isNode ? artTile(x) : media(poster(x)) || '<span class="noStill">暂无缩略图</span>';
  let badge = video ? '视频' : r ? x.kind + '资料' : x.uses.length > 1 ? x.uses.length + ' 条归属' : '';
  return (
    '<article class="asset"><div class="photo ' +
    ((k === '海报' || k === '人物照') && n?.lv !== 2
      ? 'seasonPoster'
      : x.kind === '标志'
        ? 'logoTile checkers'
        : 'wide') +
    '">' +
    btn(
      (r ? 'go:' : 'view:') + x.id,
      image +
        (video ? '<span class="film">' + ic('Film', 22) + '</span>' : '') +
        (badge ? '<span class="badge">' + badge + '</span>' : ''),
      'openAsset',
      esc(title),
    ) +
    check(x, false, n, k) +
    '</div>' +
    btn((r ? 'detail:' : 'view:') + x.id, '<b>' + esc(title) + '</b>', 'assetText') +
    '<div class="subline" title="' +
    esc(subtitle) +
    '">' +
    esc(n ? spec(x) + ' · ' + x.fmt.toUpperCase() : subtitle) +
    '</div></article>'
  );
}
function more() {
  return shownHits.length > st.limit
    ? btn(
        'more',
        '继续加载 · 还有 ' + (shownHits.length - st.limit) + ' 条' + ic('ChevronDown', 14),
        'moreBtn',
      )
    : '';
}
function wall() {
  return (
    '<div class="grid land results">' +
    shownHits
      .slice(0, st.limit)
      .map((x) => card(x, st.tab !== '全部' ? st.tab : st.type === '全部' ? '' : st.type))
      .join('') +
    '</div>' +
    more() +
    foot()
  );
}
function render(pos = 0) {
  buildCounts();
  tree();
  main.innerHTML = '<div class="inner">' + crumbs() + layout() + '</div>';
  if (pos || main.scrollTop) main.scrollTop = pos;
  observeThumbnails(main);
  syncBar();
  pickStatus();
  document.title = (st.node ? full(st.node) : input.value || currentTitle()) + ' · 影视资源库';
}
function save() {
  const { history, picked, ...other } = st;
  if (history.length >= 50) history.shift();
  history.push({ ...other, expanded: new Set(st.expanded), scroll: main.scrollTop });
}
function go(n, direct = false, free = false) {
  save();
  if (free || st.query.startsWith('node=') || st.query.startsWith('file=')) Object.assign(st, clean());
  if (n && (groups.includes(st.type) || st.autoLevel)) {
    if (st.autoLevel) st.types = [];
    st.type = '全部';
    st.autoLevel = false;
    st.raw = null;
  }
  if (n && groups.includes(st.tab)) st.tab = '全部';
  st.raw = null;
  if (!n && st.query.startsWith('scope=')) Object.assign(st, clean());
  st.episodeAll = false;
  st.node = n;
  st.mode = 'A';
  st.direct = direct;
  st.limit = 36;
  if (n)
    family(n).forEach((t) => {
      if (t.lv < 2) st.expanded.add(t.key);
    });
  document.body.classList.remove('menu');
  render();
}
function zoom(x, move = false) {
  if (!move)
    selectedList = usingRelated(x)
      ? related
      : (st.node?.lv === 2 && st.episodeAll ? st.node.direct : shownHits).filter((a) => !a.isNode && !a.demo);
  activeItem = x;
  let i = selectedList.indexOf(x),
    u = shownUses(x)[0] || x.uses[0],
    n = u.node,
    v = isVideo(x);
  let facts = [
    ['原件编号', x.id],
    [x.thumbnailOnly ? '缩略图尺寸' : '尺寸', spec(x) + (x.w ? ' px' : '')],
    ['格式', x.fmt.toUpperCase()],
    ['画质', x.quality],
    ['原文件大小', x.bytes ? fsz(x.bytes) : ''],
    ['来源', x.source],
    ['人物', x.person],
    [
      '所属集名单',
      n.lv === 2 && actorMode() && scopeEligible(n)
        ? st.actorNames[0] + ' · ' + (isGuest(n, st.actorNames[0]) ? '单集客串名单' : '集演员表')
        : '',
    ],
  ];
  const stage =
    '<div class="stage">' +
    (media(poster(x), 'bigImage', true) ||
      '<p class="unavailableImage">数据包未附这张图片，仍可查看资料并选择文件。</p>') +
    '<div class="counter">' +
    (i + 1) +
    ' / ' +
    selectedList.length +
    (IMAGES[poster(x)] ? '　缩略预览</div>' : '</div>') +
    btn('back', ic('ChevronLeft', 24), 'arrow back', '上一份', i <= 0 ? 'disabled' : '') +
    btn(
      'next',
      ic('ChevronRight', 24),
      'arrow next',
      '下一份',
      i >= selectedList.length - 1 ? 'disabled' : '',
    ) +
    '</div>';
  let links = family(n)
    .map((t) => btn('jump:' + t.key, esc(label(t)), 'textBtn'))
    .join(ic('ChevronRight', 13));
  openPanel(
    'viewer',
    stage +
      '<div class="infoPane">' +
      head((usingRelated(x) ? '关联剧目 · ' : '') + u.kind + ' · ' + x.id) +
      '<div class="mBody"><div class="location">' +
      links +
      '</div><dl>' +
      facts
        .filter((f) => f[1])
        .map(([a, b]) => '<dt>' + a + '</dt><dd>' + esc(b) + '</dd>')
        .join('') +
      '</dl><h3>全部归属与用途</h3>' +
      x.uses
        .map((t) =>
          btn(
            'jump:' + t.key,
            '<span>' + esc(full(t.node)) + ' · ' + t.kind + '</span>' + ic('ArrowUpRight', 16),
            'origin ' + (t === u ? 'active' : ''),
          ),
        )
        .join('') +
      '<p class="subtle">剧目参演信息用于查找所属作品，图片中的人物需单独核对。' +
      (x.uses.length > 1 ? '同一原件只计一次。' : '') +
      '</p></div><div class="mFoot">' +
      check(x, true) +
      '</div></div>',
  );
}
function filters() {
  return vfPicker();
}
function interpret(q) {
  const t = norm(q),
    hits = [],
    add = (title, suffix, action) => hits.push({ title, suffix, action });

  if (!t)
    return [
      { title: '张颂文', suffix: '库内名单', action: 'z:all' },
      { title: '张颂文、高叶', suffix: '同剧筛选', action: 'z:pair' },
      { title: '张颂文 客串', suffix: '单集客串名单', action: 'z:guest' },
      { title: '宽度 ≥ 1920 的剧照', suffix: '跨剧筛选', action: 'wide' },
      { title: '狂飙 · 第一季第 1 集', suffix: '单集', action: 'example' },
    ];
  let k = kinds.slice(1).find((s) => s === t);
  if (k) add(k, '资源分类', 'type:' + k);
  const file = Object.keys(records).find((id) => norm(id) === t && !records[id].isNode);
  if (file) add(file, '原件编号', 'file:' + file);
  const plan = actorQuery(q);
  if (plan && !plan.error) {
    if (!plan.simple && !k && !file)
      add(q, planSummary(plan), 'parsed:' + encodeURIComponent(JSON.stringify(plan)));
  }
  const digits = '零一二三四五六七八九十';
  const sig = t.replace(/[一二三四五六七八九十]+(?=[季集])/g, (c) =>
    c.includes('十')
      ? (c.startsWith('十') ? 1 : digits.indexOf(c[0])) * 10 +
        (c.endsWith('十') ? 0 : digits.indexOf(c.at(-1)))
      : digits.indexOf(c),
  );
  let found = DATA.nodes
    .map((n) => ({ n, arr: titles(n).map(norm) }))
    .filter((v) => v.arr.some((x) => x === t || x === sig || (!/^\d+$/.test(sig) && x.includes(sig))));
  found.sort((a, b) => Number(b.arr.includes(t)) - Number(a.arr.includes(t)) || a.n.lv - b.n.lv);
  for (let { n } of found.slice(0, 6)) add(full(n), n.kind + (n.tmdb ? ' · ' + n.tmdb : ''), 'node:' + n.key);
  return hits.slice(0, 8);
}
// 输入区的内容和已经提交的条件分开。点击词条只收进检索框，提交后再刷新结果。
