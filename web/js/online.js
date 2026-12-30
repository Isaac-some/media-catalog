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
    btn('online:' + n.key, ic('CirclePlay', 16) + (n.direct.some(workVideoId) ? '更多视频 · ' : '在线预览 · ') + videos.length, style,
      '在线预览' + n.name + '的 ' + videos.length + ' 条视频', 'aria-haspopup="dialog" data-online-key="' + esc(videos[0].key) + '"') + '</span>';
}
function openOnline(n, key) {
  const videos = onlineItems(n);
  const item = videos.find(v => v.key === key);
  if (!item) return;
  const [source, frame] = onlineUrls(item);
  const switching = modal.open && modal.querySelector('.onlineGrid');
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
function collectionLinks(n) {
  if (!isMovie(n) || !n.collection) return '';
  const c = n.collection;
  const members = works.filter(w => w.collection?.id === c.id);
  return '<div class="collectionLinks">' + media(c.poster || c.back) +
    '<b>' + esc(c.name) + '</b><span>已收录 ' + members.length + ' 部</span>' +
    members.map(w => w === n ? '<strong>' + esc(w.name) + '</strong>' :
      btn('jump:' + w.key, esc(w.name), 'textBtn', '查看《' + w.name + '》全部资源')).join('') + '</div>';
}

// Local clips and platform embeds are for viewing only. Export the simulated TOS address.
function workVideoId(x) {
  return !localCatalog && x?.kind === '预览片段' && /^BV[a-zA-Z0-9]{10}$/.test(x.bvid) ? x.bvid : '';
}
function previewButton(n, style, text = '预览片段') {
  const x = n?.lv === 0 && n.direct.find(workVideoId);
  if (!x) return '';
  return btn('watch:' + x.id, ic('Play', 16) + '<span>' + esc(text) + '</span>', style + ' workPlay',
    '播放《' + n.name + '》的预览片段', 'aria-haspopup="dialog"');
}
function openWorkVideo(x) {
  const id = workVideoId(x);
  if (!id) return;
  const frame = 'https://player.bilibili.com/player.html?bvid=' + id + '&autoplay=1&muted=1&t=4&danmaku=0';
  const title = x.node.name + ' · 预览片段';
  const local = window.catalogPreviews;
  const player = local
    ? '<video controls autoplay playsinline preload="metadata" style="width:100%;height:100%" aria-label="' + esc(title) + '"></video>'
    : '<iframe title="' + esc(title) + '" src="' + esc(frame) + '" referrerpolicy="strict-origin-when-cross-origin" ' +
      'allow="autoplay; fullscreen; picture-in-picture" allowfullscreen></iframe>';
  openPanel('onlinePanel workViewer', head(title) +
    '<div class="onlineStage"><div class="onlineFrame">' + player + '</div>' +
    '<div class="onlineCaption"><div>' + (local ? '本地片段 · 保留原声' : '若未自动播放，请点击画面中的播放键。') +
    ' <a data-online-source href="https://www.bilibili.com/video/' +
    id + '/" target="_blank" rel="noopener noreferrer">在哔哩哔哩打开 ↗</a></div>' +
    onlineEntry(x.node, 'soft') + '</div></div>' +
    '<div class="mFoot"><div><b>预览片段 · MP4 · 模拟入库</b><p>示例 TOS 地址　' +
    esc(x.tos) + '</p></div>' + check(x, true) + '</div>');
  if (local) {
    const video = modal.querySelector('video');
    video.onerror = () => {
      video.outerHTML = '<p role="status">本地片段暂时无法播放，可通过下方链接查看原视频。</p>';
    };
    video.src = '/local-preview/' + encodeURIComponent(x.key) + '.mp4';
  }
}

// 补片仅有作品归属，不能替代任一集或写入正片库存。
function extraWorkLink(w, style) {
  if (!window.catalogExtraPreviews?.includes(w.key)) return '';
  return btn('localExtra:' + w.key, ic('Play',16) + '作品实片', style, '预览《' + w.name + '》的作品片段');
}
function localWorkLink(n, style = 'textBtn') {
  if (!window.catalogPreviews) return '';
  return previewButton(n.show, style, '作品实片') || extraWorkLink(n.show, style);
}
function openExtraVideo(w) {
  if (!window.catalogExtraPreviews?.includes(w?.key)) return;
  openPanel('onlinePanel workViewer', head(w.name + ' · 作品实片') +
    '<div class="onlineStage"><div class="onlineFrame"><video controls autoplay playsinline preload="metadata" style="width:100%;height:100%"></video></div>' +
    '<div class="onlineCaption">供核对作品，未标注具体集号，不计入正片库存。</div></div>');
  const v = modal.querySelector('video');
  v.onerror = () => { v.outerHTML = '<p role="status">暂时无法播放本地片段。</p>'; };
  v.src = '/local-preview/' + encodeURIComponent(w.key) + '.mp4';
}
