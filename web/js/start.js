'use strict';
const filenameMap = new Map(all.filter((x) => !x.isNode).map((x) => [x.id.toLowerCase(), x.id]));
const keywordIndex = makeKeywordIndex();
function artTile(n) {
  const cover = poster(n);
  if (cover && n.posterFallback)
    return media(cover) + '<span class="coverCredit" title="本季暂无独立海报">整剧封面</span>';
  // A cover used for navigation is never attached to the episode as a search result.
  if (!cover && n.lv === 2 && n.show.cover) {
    return (
      media(n.show.cover) +
      '<span class="coverCredit" title="本集暂无剧照，使用所属剧目的封面">整剧封面</span>'
    );
  }
  return cover
    ? media(cover)
    : '<span class="noStill">' +
        ic('Film', 22) +
        '<b>' +
        esc(n.lv === 2 ? levelName(n) : n.name) +
        '</b><small>暂无配图</small></span>';
}
init();
if (!localCatalog) {
  const params = new URLSearchParams(location.search);
  const example = params.get('example');
  const work = nodes[params.get('work')];
  const demos = new Map([
    ['episode', '张颂文 狂飙 第1季 第5集 正片 4K'],
    ['versions', '狂飙 第1季 第1集 正片'],
    ['season', '张颂文 狂飙 第1季'],
  ]);
  if (work?.lv === 0) go(work, false, true);
  else if (example === 'crime' && batchWorks.length) openShelf();
  else search(demos.get(example) || '张颂文');
}
st.history.length = 0;
$('.crumbs [data-act="prev"]')?.remove();
