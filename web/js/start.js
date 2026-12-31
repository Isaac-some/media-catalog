'use strict';
const filenameMap = new Map(all.filter((x) => !x.isNode).map((x) => [x.id.toLowerCase(), x.id]));
const keywordIndex = makeKeywordIndex();
// Navigation artwork never creates a file, a hit or an exportable association.
const failedArtwork = new Set();
function artTile(n, layout = 'tile') {
  return '<span class="navArt" data-art-key="' + esc(n.key) + '" data-layout="' + layout + '">' +
    artContent(n, layout) + '</span>';
}
function artContent(n, layout) {
  const large = layout === 'hero';
  const available = id => id && IMAGES[id] && !failedArtwork.has(IMAGES[id]);
  function own(owner) {
    const direct = kind => owner.direct.find(x => x.kind === kind && available(x.id))?.id;
    // Only a still on the episode itself can represent its scene.
    const still = owner.lv === 2 && (available(owner.cover) ? owner.cover : direct('剧照'));
    const poster = !owner.posterFallback && available(owner.poster) ? owner.poster : direct('海报');
    const back = owner.lv === 0 && owner.cover !== owner.poster && available(owner.cover)
      ? owner.cover : !owner.backFallback && available(owner.back) ? owner.back : direct('背景图');
    const id = still || (layout === 'tile' && n.lv !== 2 ? poster || back : back || poster);
    return id && { id, portrait: id === poster };
  }
  let art = own(n), credit = '';
  if (!art && n.lv > 0) {
    if (n.lv === 2) {
      art = own(n.parent);
      credit = '本季封面';
    }
    if (!art) {
      art = own(n.show);
      credit = '整剧封面';
    }
  }
  if (!art) {
    const icon = isMovie(n) ? 'Film' : ['Tv', 'Layers', 'Clapperboard'][n.lv];
    const name = n.lv === 0 ? n.name : label(n);
    return '<span class="noStill missingArt">' + ic(icon, 24) +
      (layout === 'tile' ? '<b>' + esc(name) + '</b>' : '') + '<small>暂无封面</small></span>';
  }
  const { id, portrait } = art;
  if (layout === 'card') return portrait
    ? media(id, 'screen portraitBg') + media(id, 'floatPoster')
    : media(id, 'screen');
  const big = large && !failedArtwork.has(BIG[id]);
  const image = large && portrait
    ? media(id, 'scene portraitBg', big) + media(id, 'scene portraitScene', big)
    : media(id, large ? 'scene' : '', big);
  return image + (credit
    ? '<span class="coverCredit" title="仅用于浏览，不计入本级素材">' + credit + '</span>' : '');
}
// A stale thumbnail URL follows the same rules as missing metadata. Retry only visible artwork.
document.addEventListener('error', ({target}) => {
  const box = target.tagName === 'IMG' && target.closest('.navArt');
  if (!box?.isConnected) return;
  failedArtwork.add(target.getAttribute('src'));
  box.innerHTML = artContent(nodes[box.dataset.artKey], box.dataset.layout);
  box.querySelectorAll('img[data-thumb]').forEach(loadThumbnail);
}, true);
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
  const query = params.get('q')?.trim();
  if (query && query.length <= 180) searchTerms(typedTerms(query), '默认顺序', query);
  else if (work?.lv === 0) go(work, false, true);
  else if (demos.has(example)) search(demos.get(example));
}
st.history.length = 0;
$('.crumbs [data-act="prev"]')?.remove();
