'use strict';
const sameName = new Set(), seenTitles = new Set();
for (const w of works) {
  if (seenTitles.has(w.name)) sameName.add(w.name);
  seenTitles.add(w.name);
}
function directoryName(n) {
  if (n.lv || !sameName.has(n.name)) return label(n);
  return label(n) + ' · ' + (isMovie(n) ? '电影' : '剧') + ' ' + n.date.slice(0,4);
}
// 类型切换沿用检索中的「作品类型」，不另存一份作品列表或筛选状态。
const workTypes = [['all', '全部'], ['tv', '电视剧'], ['movie', '电影']];
const onCatalogHome = () => !st.node && !st.searched;
function workTypeFilter(type) {
  const name = workTypes.find(([key]) => key === type)?.[1];
  return fxIndex().find(t => t.field === 'medium' && t.name === name);
}
function openShelf(type) {
  const filter = workTypeFilter(type);
  if (type === 'all') return search('', 'blank');
  if (filter) search('', vfPlan([filter]));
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
// 作品分页只切换画面。总数、批量勾选和导出始终依据完整结果。
const worksPerPage = 24;
let resultWorks = [];
const pageWorks = () => resultWorks.slice(st.workPage * worksPerPage, (st.workPage + 1) * worksPerPage);
function prepareWorks() {
  resultWorks = !st.node ? matchingChildren(null) : st.searched && shownHits.length ? [st.node.show] : [];
  if (actorMode()) actorSort(resultWorks);
  if (!st.node) st.workPage = Math.max(0, Math.min(st.workPage, Math.ceil(resultWorks.length / worksPerPage) - 1));
}
function workPager() {
  if (st.node || resultWorks.length <= worksPerPage) return '';
  const start = st.workPage * worksPerPage, end = Math.min(start + worksPerPage, resultWorks.length);
  return '<div class="workPager" role="group" aria-label="作品翻页">' +
    btn('worksPrev', ic('ChevronLeft',16), 'iBtn', '上一页', start ? '' : 'disabled') +
    '<span aria-live="polite">' + nf(start + 1) + '–' + nf(end) + ' / ' + nf(resultWorks.length) + ' 部</span>' +
    btn('worksNext', ic('ChevronRight',16), 'iBtn', '下一页', end < resultWorks.length ? '' : 'disabled') +
    '</div>';
}
let previousTree;
function tree() {
  nav.hidden = $('.hamburger').hidden = !st.searched || !resultWorks.length;
  if (nav.hidden) {
    if (previousTree) nav.replaceChildren();
    previousTree = '';
    document.body.classList.remove('menu');
    return;
  }
  const prev = $('.navScroll')?.scrollTop || 0;
  // 每个节点只数本次结果中属于该节点的原件，跨集共用的原件只计一次。
  const h = n => n.deep.reduce((count, x) => count + Number(hitOrder.has(x) &&
    (x.isNode ? contains(n,x) : activeUses(x).some(u => contains(n,u.node)))), 0);
  const row = (n, title, total) => btn('go:' + n.key,
    '<span>' + esc(title) + '</span><em>' + nf(total) + '</em>',
    'treeRow ' + (n === st.node && !st.direct ? 'current' : ''), full(n));
  function sub(n) {
    const count = h(n);
    if (!count) return '';
    if (n.lv === 2) return '<div class="seasonRow dirEpisode">' + selLevel(n) +
      row(n, String(n.num).padStart(2,'0') + '　' + n.name, count) + '</div>';
    const ex = st.expanded.has(n.key);
    let s = '<div class="seasonRow ' + (n === st.node && !st.direct ? 'current' : '') + '">' +
      btn('expand:' + n.key, ic(ex ? 'ChevronDown' : 'ChevronRight', 15), 'caret',
        (ex ? '折叠' : '展开') + label(n)) +
      selLevel(n) + row(n, directoryName(n), count) + '</div>';
    if (ex) {
      const direct = n.direct.filter(x => hitOrder.has(x) && activeUses(x).some(u => u.node === n)).length;
      const name = n.lv ? '本季直属' : isMovie(n) ? '电影素材' : '整剧直属';
      s += '<div class="nested">' + (direct ? btn('direct:' + n.key,
        '<span>' + name + '</span><em>' + nf(direct) + '</em>',
        'treeRow ' + (n === st.node && st.direct ? 'current' : '')) : '') +
        n.children.map(sub).join('') + '</div>';
    }
    return s;
  }
  const html = '<div class="navTitle"><b>作品目录</b>' +
    btn('collapse', ic('ChevronsDownUp',16), 'iBtn', '收起目录') +
    '</div><div class="navScroll"><div class="treeSub">作品<span>' +
    (st.inventory ? '库存条数' : '命中条数') + '</span></div>' +
    (st.node ? resultWorks : pageWorks()).map(sub).join('') + '</div>' + workPager();
  if (previousTree === html) return;
  previousTree = html;
  nav.innerHTML = html;
  if (prev) $('.navScroll').scrollTop = prev;
}
function crumbs() {
  let s =
    (nav.hidden ? '' : btn('side', ic('PanelLeft', 17), 'iBtn', '显示或隐藏目录')) +
    (!localCatalog && onCatalogHome()
      ? shelfHeader()
      : btn('go:', st.searched ? '检索结果' : '全部作品', !st.node ? 'last' : ''));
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
    (st.mode === 'A' && kindFor(st) !== '集' ? workPager() : '') +
    (st.history.length ? btn('prev', ic('ArrowLeft', 15) + '返回上一步', 'textBtn') : '') +
    '</div>'
  );
}
// 点归属名称只查看该级资料，面包屑仍用于切换资源范围。
