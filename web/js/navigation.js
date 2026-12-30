'use strict';
function tree() {
  const prev = $('.navScroll')?.scrollTop || 0;
  let html =
    '<div class="navTitle"><b>剧集目录</b>' +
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
      ic('Layers', 16) + '<span>全部剧集</span><em>' + works.length + ' 部</em>',
      'treeRow ' + (!st.node && !st.q && !st.fmt ? 'current' : ''),
    ) + '';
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
      row(n, label(n), h(n)) +
      '</div>';
    if (ex) {
      s +=
        '<div class="nested">' +
        (n.direct.length
          ? btn(
              'direct:' + n.key,
              '<span>' +
                (n.lv ? '本季直属' : '整剧直属') +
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
    '<div class="treeSub">剧名<span>' +
    (related.length ? '关联素材' : st.inventory ? '库存条数' : '命中条数') +
    '</span></div>' +
    works
      .filter(
        (w) => (!st.query.startsWith('shows=') || matchesWork(w)) && (!st.year || w.date?.startsWith(st.year)),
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
      ic('Database', 16) + works.length + ' 部剧 · ' + (localCatalog ? '数据说明' : '样本说明') + ic('Info', 15),
      'dataNote',
    );
  nav.innerHTML = html;
  if (prev) $('.navScroll').scrollTop = prev;
}
function crumbs() {
  let s =
    btn('side', ic('PanelLeft', 17), 'iBtn', '显示或隐藏目录') +
    btn('go:', st.q ? '检索结果' : '全部剧集', !st.node ? 'last' : '');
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
