'use strict';
const sameName = new Set(works.filter(w => works.some(other => w !== other && w.name === other.name)).map(w => w.name));
function directoryName(n) {
  if (n.lv || !sameName.has(n.name)) return label(n);
  return label(n) + ' · ' + (isMovie(n) ? '电影' : '剧') + ' ' + n.date.slice(0,4);
}
// 类型切换沿用检索中的「作品类型」，不另存一份作品列表或筛选状态。
const workTypes = [['all', '全部'], ['tv', '电视剧'], ['movie', '电影']];
const onCatalogHome = () => !st.node && !st.query && !st.parseError &&
  termsFor(st).every(t => t.key.startsWith('fx_medium_'));
function workTypeFilter(type) {
  const name = workTypes.find(([key]) => key === type)?.[1];
  return fxIndex().find(t => t.field === 'medium' && t.name === name);
}
function openShelf(type) {
  const filter = workTypeFilter(type);
  if (type === 'all') return search('', 'blank');
  if (filter) searchTerms([filter]);
}
function shelfHeader() {
  const active = st.fx.medium || [];
  const buttons = workTypes.map(([type, name]) => {
    const filter = workTypeFilter(type);
    const count = type === 'all' ? works.length : filter?.refs.size || 0;
    const selected = active.length === 1 ? active.includes(filter?.key) : type === 'all';
    return btn('shelf:' + type, name + ' ' + count, '', '', 'aria-pressed="' + selected + '"');
  });
  return '<h1>全部作品</h1><div class="shelfSwitch" role="group" aria-label="作品类型">' +
    buttons.join('') + '</div>';
}
function tree() {
  const prev = $('.navScroll')?.scrollTop || 0;
  let html =
    '<div class="navTitle"><b>作品目录</b>' +
    btn('collapse', ic('ChevronsDownUp', 16), 'iBtn', '收起目录') +
    '</div><div class="navScroll">';
  const h = (n) =>
    related.length
      ? related.filter((x) => shownUses(x).some((u) => contains(n, u.node))).length
      : (n ? n.deep : allMatched).filter((x) => valid(x, n, st.tab)).length;
  const row = (n, title, total, extra = '') =>
    btn(
      'go:' + (n?.key || ''),
      extra + '<span>' + esc(title) + '</span><em>' + nf(total) + '</em>',
      'treeRow ' + (n === st.node && !st.direct ? 'current' : ''),
      n ? full(n) : title,
    );
  html +=
    btn(
      'home',
      ic('Layers', 16) + '<span>全部作品</span><em>' + works.length + ' 部</em>',
      'treeRow ' + (onCatalogHome() ? 'current' : ''),
    );
  function sub(n) {
    const ex = st.expanded.has(n.key);
    let s =
      '<div class="seasonRow ' +
      (n === st.node && !st.direct ? 'current' : '') +
      '">' +
      btn(
        'expand:' + n.key,
        ic(ex ? 'ChevronDown' : 'ChevronRight', 15),
        'caret',
        (ex ? '折叠' : '展开') + label(n),
      ) +
      selLevel(n) +
      row(n, directoryName(n), h(n)) +
      '</div>';
    if (ex) {
      s +=
        '<div class="nested">' +
        (n.direct.length
          ? btn(
              'direct:' + n.key,
              '<span>' +
                (n.lv ? '本季直属' : isMovie(n) ? '电影素材' : '整剧直属') +
                '</span><em>' +
                n.direct.filter((x) =>
                  x.uses.some(
                    (u) => u.node === n && eligible(x, u) && (st.tab === '全部' || u.kind === st.tab),
                  ),
                ).length +
                '</em>',
              'treeRow ' + (n === st.node && st.direct ? 'current' : ''),
            )
          : '') +
        n.children
          .filter((v) => v.lv !== 2 || !actorMode() || st.inventory || v === st.node || h(v) > 0)
          .map((v) =>
            v.lv === 2
              ? '<div class="seasonRow dirEpisode">' +
                selLevel(v) +
                row(v, String(v.num).padStart(2, '0') + '　' + v.name, h(v)) +
                '</div>'
              : sub(v),
          )
          .join('') +
        '</div>';
    }
    return s;
  }
  html +=
    (localCatalog
      ? ''
      : btn('z:all', ic('Search', 14) + '<span>搜索张颂文</span>', 'treeRow shortcut actorShortcut')) +
    '<div class="treeSub">作品<span>' +
    (related.length ? '关联素材' : st.inventory ? '库存条数' : '命中条数') +
    '</span></div>' +
    works
      .filter(
        (w) => fxWorkMatch(w, st.fx) && (!st.query.startsWith('shows=') || matchesWork(w)) && (!st.year || w.date?.startsWith(st.year)),
      )
      .map(sub)
      .join('') +
    (st.query.startsWith('shows=')
      ? btn('home', '查看完整目录 · ' + works.length + ' 部', 'textBtn showDirectory')
      : '') +
    (localCatalog
      ? ''
      : '<div class="treeSub">常用检索</div>' +
        [
          ['videoHub', 'MP4 视频'],
          ['wide', '宽度 ≥ 1920 的剧照'],
          ['z:guest', '张颂文 · 单集客串名单'],
          ['example', '狂飙 · 第一季第 1 集'],
        ]
          .map(([k, title]) => btn(k, ic('Search', 14) + '<span>' + title + '</span>', 'treeRow shortcut'))
          .join('')) +
    '</div>' +
    btn(
      'help',
      ic('Database', 16) + works.length + ' 部作品 · ' + (localCatalog ? '数据说明' : '样本说明') + ic('Info', 15),
      'dataNote',
    );
  nav.innerHTML = html;
  if (prev) $('.navScroll').scrollTop = prev;
}
function crumbs() {
  let s =
    btn('side', ic('PanelLeft', 17), 'iBtn', '显示或隐藏目录') +
    (!localCatalog && onCatalogHome()
      ? shelfHeader()
      : btn('go:', st.q ? '检索结果' : '全部作品', !st.node ? 'last' : ''));
  if (st.node)
    s += family(st.node)
      .map((n) => ic('ChevronRight', 13) + btn('go:' + n.key, esc(levelName(n)), st.node === n ? 'last' : ''))
      .join('');
  if (st.direct) s += ic('ChevronRight', 13) + '直属素材';
  let n = st.node;
  if (n?.lv === 2) {
    let a = n.parent.children.filter((e) => e === n || e.deep.some((x) => valid(x, e, st.tab))),
      i = a.indexOf(n);
    s +=
      '<span class="sp"></span><div class="sibling">' +
      btn('go:' + a[i - 1]?.key, ic('ChevronLeft', 14) + '上一集', '', null, i ? '' : 'disabled') +
      btn(
        'go:' + a[i + 1]?.key,
        '下一集' + ic('ChevronRight', 14),
        '',
        null,
        i < a.length - 1 ? '' : 'disabled',
      ) +
      '</div>';
  }
  return (
    '<div class="crumbs">' +
    s +
    '<span class="sp"></span>' +
    (st.history.length ? btn('prev', ic('ArrowLeft', 15) + '返回上一步', 'textBtn') : '') +
    '</div>'
  );
}
// 点归属名称只查看该级资料，面包屑仍用于切换资源范围。
