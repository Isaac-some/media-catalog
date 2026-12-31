'use strict';
const clips = all.filter((x) => x.demo);
const canPlay = (x) => !!x?.demo && !!(workVideoId(x) || vvSource(x));
const screening = (s = st) =>
  vids.includes(kindFor(s)) || !!records[s.fileId]?.demo || (s.fmt === 'mp4' && kindFor(s) === '全部');
const displayKinds = [
  '全部',
  '剧',
  '季',
  '集',
  '电影',
  '正片',
  '预告片',
  ...(!localCatalog ? ['预览片段'] : []),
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
  return shownHits.filter((x) => x.demo && !workVideoId(x));
}
function videoQueue(x) {
  if (st.node?.lv === 2 && st.episodeAll) return episodeClips(st.node);
  const q = videosInScope();
  if (!q.includes(x)) return episodeClips(x.node);
  if (st.node?.lv === 2 || st.fmt === 'mp4' || (st.mode !== 'A' && kindFor(st) !== '集')) return q;
  return q.filter((y) => y.kind === x.kind && y.node.show === x.node.show);
}
function excludedKind(k) {
  return k !== '全部' && !st.autoLevel &&
    ((st.type !== '全部' && k !== st.type) || (st.types.length > 0 && !st.types.includes(k)));
}
function mediaTabs() {
  const chosen = st.tab;
  return (
    '<div class="tabs" aria-label="按资源类型查看">' +
    displayKinds
      .map((k) => {
        const on = k === chosen,
          num = byKind[k],
          excluded = excludedKind(k);
        return btn(
          'kind:' + k,
          k +
            ' <small' +
            (on ? ' class="summary"' : '') +
            '>' +
            (on ? '<strong>' + nf(num) + '</strong>' : nf(num)) +
            '</small>',
          'tab' + (on ? ' on' : '') + (num ? '' : ' muted'),
          excluded ? '当前检索未包含' + k + '，可在搜索框或筛选中修改资源类型' : k + ' ' + num,
          'aria-pressed="' + on + '"' + (excluded ? ' disabled' : ''),
        );
      })
      .join('') +
    '</div>'
  );
}
function selectKind(k) {
  if (excludedKind(k) || (st.tab === k && !(k === '全部' && st.autoLevel))) return;
  save();
  st.raw = null;
  if (st.autoLevel) {
    st.type = '全部';
    st.types = [];
    st.autoLevel = false;
  }
  st.tab = k;
  st.workPage = 0;
  st.limit = k === '集' ? 60 : 36;
  if (vids.includes(k) && !st.direct && st.node?.lv !== 2) st.mode = 'B';
  if (k === '集') st.mode = 'A';
  render();
}
function videoButton(x, style = '', txt = '') {
  if (!x) return '';
  if (workVideoId(x)) return previewButton(x.node, 'watchLink ' + style, txt || x.kind);
  if (!canPlay(x)) return btn('watch:' + x.id, esc(x.kind) + '资料', 'textBtn', '未附预览，查看文件资料');
  const text = (txt || x.kind) + (isDemoPreview(x) ? '演示' : '');
  return btn(
    'watch:' + x.id,
    ic('CirclePlay', 16) + esc(text),
    'watchLink ' + style,
    previewTitle(x),
  );
}
function overFilm(x) {
  return canPlay(x)
    ? btn(
        'watch:' + x.id,
        ic('Play', 16) +
          '<span>' +
          (localFeature(x) ? '正片 · ' + demoLabel(x)
            : (x.node.lv === 2 ? '第 ' + x.node.num + ' 集' : '全剧') +
              x.kind + (isDemoPreview(x) ? '演示' : '')) +
          '</span>',
        'coverPlay',
        previewTitle(x),
      )
    : '';
}
// 卡片上的集数与打开后的分集列表按同一规则计算，一集有多条命中也只列一次。
function matchingChildren(n, hits = shownHits) {
  const index = hits === shownHits ? hitOrder : new Set(hits);
  return (n ? n.children : works).filter(child =>
    child.deep.some(x => index.has(x) && valid(x, child, st.tab)));
}
function seasonCount(n, count) {
  const expected = verTotals[n.show.key]?.[n.num];
  const fullSeason = (expected === n.children.length ? '全季 ' : '已收录 ') + n.children.length + ' 集';
  if ((!st.searched || st.inventory) && count === n.children.length) return fullSeason;
  if (!count) return (kindFor(st) === '季' ? '本季资料' : '本季直属素材') + ' · ' + fullSeason;
  return (st.searched ? '命中 ' : '涉及 ') + count + ' 集 / ' + fullSeason;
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
      (localFeature(x) ? artTile(n) : media(x.id) || '<span class="noStill">' + ic('Video', 22) + '<small>暂无缩略图</small></span>') +
        (canPlay(x) ? '<span class="film">' + ic('Play', 18) + '</span>' : '') +
        '<span class="badge">' +
        esc(x.kind) +
        (localFeature(x) ? ' · ' + demoLabel(x) : isDemoPreview(x) ? '演示 · 0:05' : canPlay(x) ? '' : ' · 无预览') +
        '</span>',
      'openAsset',
      localFeature(x) ? previewTitle(x) :
        (canPlay(x) ? '播放 ' : '查看文件 ') + full(n) + ' ' + x.kind + (isDemoPreview(x) ? '演示' : ''),
    ) +
    check(x) +
    '</div>' +
    btn('watch:' + x.id, '<b>' + esc(n.show.name) + (workVideoId(x) ? '' : ' · ' + shotLabel(x)) + '</b>', 'assetText') +
    '<div class="subline">' +
    esc(workVideoId(x) ? (window.catalogPreviews ? '本地实片 · 8 秒' : '哔哩哔哩') : x.kind === '正片' ? vvSpec(x) : n.lv === 2 ? n.name : x.kind) +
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
    hasCover = artTile(n);
  const pic = btn('go:' + n.key, hasCover + epBadge(n), 'openAsset', '查看' + full(n));
  const title = levelName(n) + (!/^第\s*\d+\s*集$/.test(n.name) && n.name ? ' · ' + n.name : '');
  const controls = self || clips.length ? epOptions(n, clips) : '';
  return (
    '<article class="asset singleEp" data-episode="' +
    n.key +
    '"><div class="photo wide">' +
    pic +
    (isDemoPreview(first) ? '<span class="length">' + (localFeature(first) ? demoLabel(first) : '演示 0:05') + '</span>' : '') +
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
  const episodes = new Map();
  for (const e of list) {
    if (!episodes.has(e.show)) episodes.set(e.show, []);
    episodes.get(e.show).push(e);
  }
  const byShow = [...episodes.keys()];
  if (actorMode()) actorSort(byShow);
  const orderedList = byShow.slice(0, st.limit).flatMap(w => episodes.get(w)).slice(0, st.limit);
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
            media(localFeature(x) ? x.node.cover || x.node.show.cover : poster(x)) +
              '<span>' + esc(x.isNode ? label(x) : x.id) + '</span>',
            'fileCell',
          ) +
          '</td><td>' +
          esc(pathFor(x)) +
          '</td><td>' +
          esc(x.isNode ? x.kind : uniq(activeUses(x).map((u) => u.kind)).join(' / ')) +
          '</td><td>' +
          (x.isNode
            ? '—'
            : workVideoId(x) ? 'MP4 · 模拟入库'
            : x.demo && x.kind === '正片'
              ? esc(vvSpec(x))
              : spec(x) + (x.demo && !localCatalog ? ' · 5 秒' : '')) +
          '</td><td>' +
          esc(localFeature(x) && !x.sampleSpec ? '演示样本' : x.source || '资料') +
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
  const n = st.node;
  if (n?.lv === 2) return episodePanel(n);
  const matched = n ? matchingChildren(n) : resultWorks;
  const toggles =
    '<div class="switch">' +
    [
      ['A', 'GalleryVerticalEnd', '分层聚合'],
      ['B', 'LayoutGrid', st.searched ? '命中平铺' : '平铺浏览'],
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
    count = shownHits.length;
  const missing = epTab ? shownHits.filter((e) => !mainFilm(episodeClips(e).filter(canPlay))).length : 0;
  const scopeText =
    epTab && count
      ? count - missing + (localCatalog ? ' 集可播放正片' : ' 集可播放正片演示') + (missing ? '，' + missing + ' 集暂无正片预览' : '')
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
  if (!count)
    content =
      '<div class="empty">' +
      ic('FileSearch', 39) +
      '<h2>没有符合条件的结果</h2><p>' +
      emptyReason(total) +
      '</p>' +
      btn('clear', '清除条件', 'primary') +
      btn('home', '查看全部作品', 'soft') +
      '</div>';
  else if (st.mode === 'A') content = epTab ? episodeGroups() : grouped(matched, n);
  else content = st.mode === 'C' ? mediaTable() : wall();
  const top = n ? hero(n) + levelFacts(n) + collectionLinks(n) : pageHeader(matched);
  return (
    tags() +
    top +
    (n?.lv === 0 ? relatedCast() : '') +
    scopeContext(n) +
    mediaTabs() +
    '<div class="toolbar">' +
    choose +
    note +
    verBar(n) +
    '<div class="sp"></div>' +
    toggles +
    actions +
    '</div>' +
    content
  );
}
