'use strict';
const clips = all.filter((x) => x.demo);
const screening = (s = st) =>
  vids.includes(kindFor(s)) || !!records[s.fileId]?.demo || (s.fmt === 'mp4' && kindFor(s) === '全部');
const displayKinds = [
  '全部',
  '剧',
  '季',
  '集',
  '正片',
  '预告片',
  '剧照',
  '海报',
  '背景图',
  '人物照',
  '标志',
  '宣传片',
  '花絮',
  '短视频',
];
const shotLabel = (x) => (x.node.lv === 2 ? label(x.node.parent) + ' ' + levelName(x.node) : '全剧');
const episodeClips = (n) => n.direct.filter((x) => x.demo);
const mainFilm = (arr) => arr.find((x) => x.kind === '正片');
const trailer = (arr) => arr.find((x) => x.kind === '预告片');
function videosInScope() {
  const k = kindFor(st);
  if (k === '集') return shownHits.filter((n) => n.isNode && n.lv === 2).flatMap(episodeClips);
  return shownHits.filter((x) => x.demo);
}
function videoQueue(x) {
  const q = videosInScope();
  if (!q.includes(x)) return episodeClips(x.node);
  if (st.node?.lv === 2 || st.fmt === 'mp4' || (st.mode !== 'A' && kindFor(st) !== '集')) return q;
  return q.filter((y) => y.kind === x.kind && y.node.show === x.node.show);
}
function mediaTabs() {
  const chosen = kindFor(st);
  return (
    '<div class="tabs" aria-label="按资源类型查看">' +
    displayKinds
      .map((k) => {
        const on = k === chosen,
          num = byKind[k];
        return btn(
          'kind:' + k,
          k +
            ' <small' +
            (on ? ' class="summary"' : '') +
            '>' +
            (on ? '<strong>' + nf(num) + '</strong>' : nf(num)) +
            '</small>',
          'tab' + (on ? ' on' : '') + (num ? '' : ' muted'),
          k + ' ' + num,
          'aria-pressed="' + on + '"',
        );
      })
      .join('') +
    '</div>'
  );
}
function selectKind(k) {
  if (kindFor(st) === k && !(k === '全部' && st.autoLevel)) return;
  save();
  st.raw = null;
  st.type = '全部';
  st.types = [];
  st.tab = k;
  st.autoLevel = false;
  st.limit = k === '集' ? 60 : 36;
  if (vids.includes(k) && !st.direct && st.node?.lv !== 2) st.mode = 'B';
  if (k === '集') st.mode = 'A';
  render();
}
function videoButton(x, style = '', txt = '') {
  if (!x) return '';
  const text = txt || x.kind;
  return btn(
    'watch:' + x.id,
    ic('CirclePlay', 16) + esc(text),
    'watchLink ' + style,
    '播放' + full(x.node) + '的' + x.kind + ' · 5 秒演示',
  );
}
function overFilm(x) {
  return x
    ? btn(
        'watch:' + x.id,
        ic('Play', 16) +
          '<span>' +
          (x.node.lv === 2 ? '第 ' + x.node.num + ' 集' : '全剧') +
          x.kind +
          '</span>',
        'coverPlay',
        '播放' + full(x.node) + '的' + x.kind + ' · 5 秒演示',
      )
    : '';
}
// 卡片上的集数与打开后的分集列表按同一规则计算，一集有多条命中也只列一次。
function matchingChildren(n, hits = shownHits) {
  return (n ? n.children : works).filter((child) => hits.some((x) => valid(x, child, st.tab)));
}
function seasonCount(n, count) {
  const fullSeason = '全季 ' + n.children.length + ' 集';
  if (st.inventory && count === n.children.length) return fullSeason;
  if (!count) return (kindFor(st) === '季' ? '本季资料' : '本季直属素材') + ' · ' + fullSeason;
  return '命中 ' + count + ' 集 / ' + fullSeason;
}
function seasonCard(n) {
  const a = hitIn(n),
    count = matchingChildren(n, a).length,
    lead = mainFilm(a) || trailer(a);
  const caption = seasonCount(n, count);
  const card =
    '<div class="photo seasonPoster">' +
    artTile(n) +
    '</div><b>' +
    esc(label(n)) +
    '</b><span>' +
    caption +
    '</span>';
  return (
    '<div class="seasonTileWrap">' +
    btn('go:' + n.key, card, 'episodeTile', '查看' + label(n) + '，' + caption) +
    overFilm(lead) +
    check(n) +
    '</div>'
  );
}
function childGroups(n, matched) {
  const season = n.lv === 1;
  const head = season
    ? groupHead('分集浏览', seasonCount(n, matched.length))
    : groupHead('季与集', matched.length + ' 个分组');
  const tiles = matched.map((child) => (season ? episodeTile(child) : seasonCard(child))).join('');
  return (
    '<section class="childGroups">' +
    head +
    '<div class="grid ' +
    (season ? 'land' : 'port') +
    '">' +
    tiles +
    '</div></section>'
  );
}
function demoCard(x) {
  const n = x.node;
  return (
    '<article class="asset filmCard"><div class="photo wide">' +
    btn(
      'watch:' + x.id,
      media(x.id) +
        '<span class="film">' +
        ic('Play', 18) +
        '</span><span class="badge">' +
        x.kind +
        ' · 0:05</span>',
      'openAsset',
      '播放 ' + full(n) + ' ' + x.kind,
    ) +
    check(x) +
    '</div>' +
    btn('watch:' + x.id, '<b>' + esc(n.show.name) + ' · ' + shotLabel(x) + '</b>', 'assetText') +
    '<div class="subline">' +
    esc(x.kind === '正片' ? vvSpec(x) : n.lv === 2 ? n.name : x.kind) +
    ' · ' +
    esc(x.id) +
    '</div></article>'
  );
}
function epOptions(n, items = episodeClips(n)) {
  const film = mainFilm(items),
    tr = trailer(items);
  return (
    '<div class="epLinks">' +
    (film ? videoButton(film) : '<span class="missing">暂无正片</span>') +
    videoButton(tr) +
    '</div>'
  );
}
function episodeTile(n, withPath = false) {
  const a = hitIn(n),
    self = a.includes(n),
    clips = self ? episodeClips(n) : a.filter((x) => x.demo);
  const film = mainFilm(clips),
    tr = trailer(clips),
    first = film || tr,
    hasCover = n.cover ? artTile(n) : first ? media(first.id) : artTile(n);
  const pic = btn('go:' + n.key, hasCover + epBadge(n), 'openAsset', '查看' + full(n));
  const title = levelName(n) + (!/^第\s*\d+\s*集$/.test(n.name) && n.name ? ' · ' + n.name : '');
  const controls = self || clips.length ? epOptions(n, clips) : '';
  return (
    '<article class="asset singleEp" data-episode="' +
    n.key +
    '"><div class="photo wide">' +
    pic +
    (first ? '<span class="length">0:05</span>' : '') +
    vvVersionLink(film, true) +
    check(n) +
    '</div>' +
    btn('go:' + n.key, '<b>' + esc(title) + '</b>', 'assetText', full(n)) +
    (n.date || n.min
      ? '<div class="epDate">' +
        [n.date, n.min ? n.min + ' 分钟' : '']
          .filter(Boolean)
          .map((v) => '<span>' + esc(v) + '</span>')
          .join('') +
        '</div>'
      : '') +
    (withPath ? '<div class="subline">' + esc(full(n.parent)) + '</div>' : '') +
    '<div class="epBottom">' +
    controls +
    btn('detail:' + n.key, '资料' + ic('ChevronRight', 13), 'textBtn epInfo', '查看' + full(n) + '的资料') +
    '</div></article>'
  );
}
function episodeGroups() {
  const ordered = new Map(),
    list = shownHits.filter((x) => x.isNode && x.lv === 2);
  const byShow = uniq(list.map((n) => n.show));
  if (actorMode()) actorSort(byShow);
  const orderedList = byShow.flatMap((w) => list.filter((n) => n.show === w)).slice(0, st.limit);
  for (const e of orderedList) {
    if (!ordered.has(e.parent)) ordered.set(e.parent, []);
    ordered.get(e.parent).push(e);
  }
  return (
    [...ordered]
      .map(
        ([season, entries]) =>
          '<section class="seasonBlock">' +
          groupHead(
            full(season),
            '',
            btn('go:' + season.key, '本季信息' + ic('ChevronRight', 13), 'textBtn'),
          ) +
          '<div class="grid land">' +
          entries.map((e) => episodeTile(e)).join('') +
          '</div></section>',
      )
      .join('') + more()
  );
}
function episodeOverview(n) {
  const local = shownHits.filter((x) => x.demo && x.node === n);
  const film = mainFilm(local),
    tr = trailer(local),
    lead = film || tr;
  const title = levelName(n) + (!/^第\s*\d+\s*集$/.test(n.name) && n.name ? ' · ' + n.name : '');
  const facts = [parentRecords(n), esc(n.date), n.min ? esc(n.min) + ' 分钟' : ''].filter(Boolean).join('　');
  const has = shownHits.includes(n);
  const cover = lead
    ? btn(
        'watch:' + lead.id,
        media(lead.id) +
          '<span class="film">' +
          ic('Play', 21) +
          '</span><span class="badge">' +
          lead.kind +
          ' · 5 秒演示</span>',
        'openAsset',
        '播放' + full(n) + '的' + lead.kind,
      )
    : artTile(n);
  const ops =
    vvVersionLink(film) +
    (film && tr ? videoButton(tr, '', '播放预告片') : '') +
    (has && !film ? '<span class="missing">暂无正片</span>' : '') +
    btn('detail:' + n.key, ic('BookOpen', 15) + '单集资料', 'textBtn') +
    check(n, true);
  return (
    '<section class="epOverview"><div class="photo wide">' +
    cover +
    '</div><div class="episodeFacts"><div class="epMeta">' +
    facts +
    '</div>' +
    levelHeading(n, title) +
    (levelIntro(n, n.desc) || '<p>暂无单集简介</p>') +
    '<div class="episodeActions">' +
    ops +
    '</div></div></section>'
  );
}
function mediaTable() {
  const jump = (x) => (x.demo ? 'watch:' : x.isNode ? 'go:' : 'view:');
  return (
    '<div class="tableWrap"><table><thead><tr><th>资料 / 素材</th><th>归属</th><th>分类</th><th>规格</th><th>来源</th><th>预览 / 选择</th></tr></thead><tbody>' +
    shownHits
      .slice(0, st.limit)
      .map(
        (x) =>
          '<tr><td>' +
          btn(
            jump(x) + x.id,
            media(poster(x)) + '<span>' + esc(x.isNode ? label(x) : x.id) + '</span>',
            'fileCell',
          ) +
          '</td><td>' +
          esc(pathFor(x)) +
          '</td><td>' +
          esc(x.isNode ? x.kind : uniq(activeUses(x).map((u) => u.kind)).join(' / ')) +
          '</td><td>' +
          (x.isNode
            ? '—'
            : x.demo && x.kind === '正片'
              ? esc(vvSpec(x))
              : spec(x) + (x.demo ? ' · 5 秒' : '')) +
          '</td><td>' +
          esc(x.source || '资料') +
          '</td><td>' +
          '<div class="cellActions">' +
          (x.demo ? videoButton(x, '', '播放') : x.lv === 2 ? epOptions(x) : '') +
          check(x) +
          '</div>' +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table></div>' +
    more() +
    foot()
  );
}
function layout() {
  const n = st.node,
    matched = matchingChildren(n);
  if (!n && actorMode()) actorSort(matched);
  const toggles =
    '<div class="switch">' +
    [
      ['A', 'GalleryVerticalEnd', '分层聚合'],
      ['B', 'LayoutGrid', '命中平铺'],
      ['C', 'List', '明细列表'],
    ]
      .map(([v, i, t]) =>
        btn(
          'mode:' + v,
          ic(i, 16) + '<span>' + t + '</span>',
          st.mode === v ? 'on' : '',
          t,
          'aria-pressed="' + (st.mode === v) + '"',
        ),
      )
      .join('') +
    '</div>';
  const total = n ? (st.direct ? n.direct : n.deep) : all;
  const epTab = kindFor(st) === '集',
    v = videosInScope(),
    count = shownHits.length;
  const missing = epTab ? shownHits.filter((e) => !mainFilm(episodeClips(e))).length : 0;
  const scopeText =
    epTab && count
      ? count - missing + ' 集可播放正片' + (missing ? '，' + missing + ' 集暂无正片' : '')
      : v.length
        ? '视频预览 5 秒，导出含示例 TOS 地址'
        : '';
  const actions =
    btn('filter', ic('SlidersHorizontal', 16) + '筛选', 'filterBtn') +
    btn('export', ic('Download', 16) + '导出已选', 'filterBtn selDownload', '', 'disabled');
  const choose = count
    ? btn('selHere', '全选当前结果', 'selHere', '', 'role="checkbox" aria-checked="false"')
    : '';
  const note = scopeText
    ? '<div class="clipNote">' + ic('Info', 15) + '<span>' + scopeText + '</span></div>'
    : '';
  let content = '';
  if (related.length) content = relatedGallery();
  else if (!count)
    content =
      '<div class="empty">' +
      ic('FileSearch', 39) +
      '<h2>没有符合条件的结果</h2><p>' +
      emptyReason(total) +
      '</p>' +
      btn('clear', '清除条件', 'primary') +
      btn('home', '查看全部剧集', 'soft') +
      '</div>';
  else if (st.mode === 'A') content = epTab ? episodeGroups() : grouped(matched, n);
  else content = st.mode === 'C' ? mediaTable() : wall();
  const top = n
    ? (n.lv === 2 && st.mode === 'A' && !epTab && count ? episodeOverview(n) : hero(n)) +
      levelFacts(n) +
      relationship(n)
    : pageHeader(matched);
  return (
    tags() +
    top +
    actorBar(matched, n) +
    mediaTabs() +
    '<div class="toolbar">' +
    choose +
    note +
    '<div class="sp"></div>' +
    (related.length ? '' : toggles) +
    actions +
    '</div>' +
    verBar(n) +
    content
  );
}
