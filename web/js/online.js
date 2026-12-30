'use strict';
// A source video is a reference, never a file, a selectable hit, or a playable edition.
const onlineTypes = new Map([
  ['Trailer', '预告片'], ['Teaser', '先导预告'], ['Clip', '片段'],
  ['Featurette', '制作特辑'], ['Behind the Scenes', '幕后花絮'],
  ['Bloopers', '拍摄趣事'], ['Opening Credits', '片头'],
]);
function onlineUrls(v) {
  if (v.site === 'YouTube' && /^[\w-]{11}$/.test(v.key))
    return ['https://www.youtube.com/watch?v=' + v.key, 'https://www.youtube-nocookie.com/embed/' + v.key];
  if (v.site === 'Vimeo' && /^\d+$/.test(v.key))
    return ['https://vimeo.com/' + v.key, 'https://player.vimeo.com/video/' + v.key + '?dnt=1'];
  return null;
}
// These three Vimeo records allowed embedding at collection time, but the
// player currently returns 401/403. Keep the original permission for later review.
const externalOnly = new Set(['Vimeo:169723298', 'Vimeo:192607683', 'Vimeo:418514851']);
const mayEmbed = v => v.embed === true && !externalOnly.has(v.site + ':' + v.key);
function onlineItems(n) {
  if (localCatalog || !n?.onlineVideos) return [];
  const order = [...onlineTypes.keys()];
  return n.onlineVideos.filter(v => onlineTypes.has(v.type) && onlineUrls(v))
    .sort((a, b) => Number(mayEmbed(b)) - Number(mayEmbed(a)) || order.indexOf(a.type) - order.indexOf(b.type));
}
function onlineEntry(n, style = 'heroInfo') {
  const videos = onlineItems(n);
  if (!videos.length) return '';
  return '<span data-online-work="' + esc(n.key) + '">' +
    btn('online:' + n.key, ic('CirclePlay', 16) + '在线预览 · ' + videos.length, style,
      '在线预览' + n.name + '的 ' + videos.length + ' 条视频', 'aria-haspopup="dialog" data-online-key="' + esc(videos[0].key) + '"') + '</span>';
}
function openOnline(n, key) {
  const videos = onlineItems(n);
  const item = videos.find(v => v.key === key);
  if (!item) return;
  const [source, frame] = onlineUrls(item);
  const switching = modal.open && modal.classList.contains('onlinePanel');
  if (!switching) {
    const buttons = videos.map((v, i) =>
      btn('online:' + n.key,
        '<span>' + String(i + 1).padStart(2, '0') + '</span><span><strong>' +
        onlineTypes.get(v.type) + '</strong> · ' + v.site + (mayEmbed(v) ? '' : ' · 仅跳转') +
        '<small>' + esc(v.name) + '</small></span>',
        'onlineRow', v.name, 'data-online-key="' + esc(v.key) + '"')
    ).join('');
    openPanel('onlinePanel', head(n.name + ' · 在线预览') +
      '<div class="onlineGrid"><div class="onlineStage"></div><section class="onlineSide">' +
      '<h3>视频列表 <small>' + videos.length + ' 条</small></h3>' +
      '<div class="onlineList">' + buttons + '</div></section></div>');
  }
  // Never infer playability from iframe.load. A provider can reject a region or require login.
  const external = '<a data-online-source href="' + esc(source) +
    '" target="_blank" rel="noopener noreferrer">在 ' + item.site + ' 打开 ↗</a>';
  const player = mayEmbed(item)
    ? '<iframe title="' + esc(item.name) + '" src="' + esc(frame) +
      '" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>'
    : '<div class="onlineOff">' + ic('CirclePlay', 36) + '<p>站内暂不可播放，可前往来源平台查看</p>' +
      (item.site === 'Vimeo' ? '<p>Vimeo 可能需要完成平台验证。</p>' : '') + external + '</div>';
  modal.querySelector('.onlineStage').innerHTML =
    '<div class="onlineFrame">' + player + '</div><div class="onlineCaption">' +
    '<b>' + onlineTypes.get(item.type) + ' · ' + esc(item.name) + '</b>' +
    (mayEmbed(item) ? '<div>无法播放？' + external + '</div>' : '') +
    '</div><p class="onlineNotice">视频来自 ' + item.site + '，仅供在线预览，不计入文件库存或导出清单。</p>';
  for (const b of modal.querySelectorAll('.onlineRow')) b.setAttribute('aria-pressed', String(b.dataset.onlineKey === key));
}
const batchWorks = localCatalog ? [] : works.filter(w => w.batch === 'crime');
const shelves = [['all', '全部'], ['tv', '电视剧'], ['movie', '电影']];
const onShelf = (type) => batchWorks.filter(w => type === 'all' || w.mediaType === type);
function openShelf(type = 'all') {
  if (!onShelf(type).length) return;
  save();
  Object.assign(st, clean(), {node: null, mode: 'A', shelf: type,
    expanded: new Set(), query: 'shows=' + onShelf(type).map(w => w.key).join(',')});
  document.body.classList.remove('menu');
  render();
}
function shelfHeader() {
  return '<div class="pageTitle shelfHead"><h1>新入库作品</h1><div class="shelfSwitch">' +
    shelves.map(([key, label]) => btn('shelf:' + key, label + ' ' + onShelf(key).length,
      '', '', 'aria-pressed="' + (st.shelf === key) + '"')).join('') + '</div></div>';
}
function collectionLinks(n) {
  if (!isMovie(n) || !n.collection) return '';
  const c = n.collection;
  const members = works.filter(w => w.collection?.id === c.id);
  return '<div class="collectionLinks">' + media(c.poster || c.back) +
    '<b>' + esc(c.name) + '</b><span>已收录 ' + members.length + ' 部</span>' +
    members.map(w => w === n ? '<strong>' + esc(w.name) + '</strong>' :
      btn('jump:' + w.key, esc(w.name), 'textBtn', '查看《' + w.name + '》全部资源')).join('') + '</div>';
}
