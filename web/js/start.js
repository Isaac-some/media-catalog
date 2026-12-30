'use strict';
const filenameMap = new Map(all.filter((x) => !x.isNode).map((x) => [x.id.toLowerCase(), x.id]));
const keywordIndex = makeKeywordIndex();
function artTile(n) {
  const cover = poster(n);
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
