'use strict';
const filenameMap = new Map(all.filter((x) => !x.isNode).map((x) => [x.id.toLowerCase(), x.id]));
const keywordIndex = makeKeywordIndex();
function artTile(n) {
  const cover = poster(n);
  // A cover used for navigation is never attached to the episode as a search result.
  if (!cover && n.lv === 2 && n.show.cover) {
    return media(n.show.cover) +
      '<span class="coverCredit" title="本集暂无剧照，使用所属剧目的封面">整剧封面</span>';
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
search('张颂文');
st.history.length = 0;
$('.crumbs [data-act="prev"]')?.remove();
