'use strict';
let previewQueue = [],
  previewPos = -1;
function stopVideo() {
  previewQueue = [];
  previewPos = -1;
  const v = modal.querySelector('video');
  if (!v) return;
  v.pause();
  v.removeAttribute('src');
  v.load();
}
// 仅本机演示站替换正片按钮的播放源。保留原文件、检索和导出所用的归属与规格。
const localFeature = x => window.catalogPreviews && !localCatalog && x?.demo && x.kind === '正片';
const unavailableSamples = new Set();
function featureSample(x) {
  if (!localFeature(x)) return null;
  // 未能取得本片时只借用这两份已核实的样片，不逐部探测或预载视频。
  return [x.node.show, nodes.tv_210757, nodes.tv_1396].find(w => w && !unavailableSamples.has(w.key) &&
    (workVideoId(records['P_' + w.key]) || window.catalogExtraPreviews?.includes(w.key)));
}
function demoLabel(x) {
  if (!localFeature(x)) return isDemoPreview(x) ? '5 秒演示' : '';
  const sample = featureSample(x);
  return !sample ? '暂无片段' : sample === x.node.show ? '作品片段' : '借用演示';
}
function previewTitle(x) {
  if (!localFeature(x)) return '播放' + full(x.node) + '的' + x.kind + (localCatalog ? '' : ' · 5 秒演示');
  const sample = featureSample(x);
  if (!sample) return '本地片段暂时无法播放';
  return sample === x.node.show
    ? '播放《' + sample.name + '》的作品片段，未对应到具体集号'
    : '借用《' + sample.name + '》的片段演示，非《' + x.node.show.name + '》正片';
}
// 预览与原件地址独立。内网模式只能播放数据包提供的相对路径。
function vvSource(x) {
  if (x.bvid) return '';
  if (localFeature(x)) {
    const sample = featureSample(x);
    return sample ? '/local-preview/' + encodeURIComponent(sample.key) + '.mp4' : '';
  }
  if (!localCatalog) return './assets/clips/' + encodeURIComponent(x.previewId || x.id) + '.mp4';
  return typeof x.preview === 'string' && /^\.\/assets\/clips\/[A-Za-z0-9_-]+\.(mp4|webm)$/i.test(x.preview)
    ? x.preview
    : '';
}
// 公共样本中的模拟正片和预告片使用演示流。平台作品片段与内网预览另行播放。
const isDemoPreview = (x) => !!x?.demo && !localCatalog && !workVideoId(x);
// 原件的版本归属于同一集的同一种用途。演示流仅负责预览，勾选始终指向具体文件。
function vvSpec(x) {
  if (localFeature(x) && !x.sampleSpec) return '规格暂缺';
  if (!localCatalog && !x.sampleSpec) return '5 秒演示 · ' + (x.fmt || 'mp4').toUpperCase();
  const quality = x.quality;
  return [quality || '清晰度待核', x.edition, x.fmt?.toUpperCase()].filter(Boolean).join(' · ');
}
function vvFamily(x) {
  const files = x.node.direct.filter((t) => t.demo && t.kind === x.kind);
  return files.sort((a, b) => Number(shownHits.includes(b)) - Number(shownHits.includes(a)));
}
function vvVersionLink(film, compact = false) {
  if (!film) return '';
  const files = vvFamily(film);
  const label = files.length + ' 个版本';
  const available = files.filter((x) => shownHits.includes(x));
  const focus = available[0] || film;
  const clarity = uniq(
    (available.length ? available : files).map((x) => x.quality).filter((q) => q && q !== '低清演示'),
  ).join(' / ');
  const cl = compact ? 'vvBadge' : 'vvView';
  if (files.length === 1)
    return clarity ? '<span class="' + cl + '">' + esc(compact ? clarity : vvSpec(focus)) + '</span>' : '';
  const count =
    available.length && available.length !== files.length
      ? (st.searched ? '命中 ' : '当前可选 ') + available.length + '/' + files.length + ' 版'
      : label;
  const txt = compact ? [clarity, count].filter(Boolean).join(' · ') : '正片版本 · ' + count;
  return btn(
    'vvOpen:' + focus.id,
    esc(txt) + ic('ChevronDown', 14),
    cl,
    '切换正片版本 · ' + full(film.node) + ' · ' + label + (isDemoPreview(film) ? ' · ' + demoLabel(film) : ''),
  );
}
function vvOptions(x) {
  const files = vvFamily(x);
  if (files.length < 2) return '';
  const matched = files.filter((f) => shownHits.includes(f));
  const buttons = files
    .map((f) => {
      const outside = matched.length && !matched.includes(f);
      const title = vvSpec(f);
      const desc = [
        files.some((t) => t !== f && vvSpec(t) === title) ? f.id : '',
        outside ? '其他库存' : '',
        localCatalog && !vvSource(f) ? '暂无预览' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      return btn(
        'vvSwitch:' + f.id,
        '<i></i><span>' + esc(title) + '</span>' + (desc ? '<small>' + esc(desc) + '</small>' : ''),
        'vvChoice',
        title + ' · ' + f.id + (outside ? ' · 其他库存' : ''),
        'aria-pressed="' + (f === x) + '"',
      );
    })
    .join('');
  return (
    '<div class="vvOptions" role="group" aria-label="切换' +
    esc(x.kind) +
    '版本"><b>' +
    esc(x.kind) +
    '版本</b><span>切换预览不改动已选清单</span>' +
    buttons +
    '</div>'
  );
}
function vvInfo(x, src) {
  const n = x.node;
  const links = family(n)
    .map((t) => btn('jump:' + t.key, esc(label(t)), 'textBtn'))
    .join(ic('ChevronRight', 13));
  const sourceSpec = localCatalog || !!x.sampleSpec;
  const address = expAddress(x);
  const sample = localFeature(x)
    ? previewTitle(x) + '。' + (sourceSpec ? '以下为入库样例规格。' : '') +
      (vvFamily(x).length > 1 ? '各版本共用同一段演示画面。' : '')
    : localCatalog
    ? ''
    : sourceSpec
      ? vvFamily(x).length > 1
        ? '各版本共用 5 秒演示画面，仅用于测试选版。以下为样例规格。'
        : '播放的是 5 秒演示画面。以下为样例规格。'
      : '5 秒演示画面 · 无声';
  const facts = [
    ['文件编号', x.id],
    ['用途', x.kind],
    ...(sourceSpec
      ? [
          ['清晰度', x.quality || '待核'],
          ['特殊格式', x.edition || '待核'],
          ['原件尺寸', x.w && x.h ? spec(x) + ' 像素' : '待核'],
          ['原件格式', x.fmt?.toUpperCase() || '待核'],
          ...(x.bytes ? [['原件大小', fsz(x.bytes)]] : []),
        ]
      : []),
    ...(address ? [[localCatalog ? 'TOS 地址' : 'TOS 地址（示例）', address]] : []),
    ['首播日期', n.date || '待补充'],
    ...(n.min ? [['本集时长', n.min + ' 分钟']] : []),
    ...(!localCatalog && !localFeature(x) ? [['演示片规格', '192 × 108 像素 · MP4']] : []),
    ...(!sourceSpec && !localFeature(x) && x.bytes ? [['演示片大小', fsz(x.bytes)]] : []),
  ];
  const fields = facts
    .map(([a, b]) =>
      a.startsWith('TOS 地址')
        ? '<dt class="tosKey">' + a + '</dt><dd class="tosValue">' + esc(b) + '</dd>'
        : '<dt>' + a + '</dt><dd>' + esc(b) + '</dd>',
    )
    .join('');
  return (
    head(x.kind + (src ? (isDemoPreview(x) ? '演示' : '预览') : '详情')) +
    '<div class="mBody"><div class="location">' +
    links +
    '</div>' +
    vvOptions(x) +
    (localFeature(x) ? '' : localWorkLink(n)) +
    (sample ? '<div class="sampleNote">' + esc(sample) + '</div>' : '') +
    '<dl>' +
    fields +
    '</dl><h3>' +
    (n.lv === 2 ? '单集' : '剧集') +
    '简介</h3><p class="subtle">' +
    esc(n.desc || '暂无简介') +
    '</p></div><div class="mFoot">' +
    check(x, true) +
    (localCatalog || localFeature(x) ? '' : vvDownload(x, src)) +
    '</div>'
  );
}
function vvDownload(x, src) {
  const filename = x.node.show.name + '-' + shotLabel(x) + '-' + x.kind + '-演示.mp4';
  return (
    '<a class="primary" href="' +
    esc(src) +
    '" download="' +
    esc(filename) +
    '">' +
    ic('Download', 16) +
    '下载演示片</a>'
  );
}
function vvCounter(index, total, x) {
  const sample = featureSample(x);
  let caption = localCatalog ? '' : '5 秒低清演示 · 无声';
  if (localFeature(x)) caption = !sample ? '暂无片段'
    : sample === x.node.show ? '作品片段 · 未对应具体集号' : '借用演示 · 非本片';
  return [total > 1 ? nf(index + 1) + ' / ' + nf(total) : '', caption]
    .filter(Boolean)
    .join('　');
}
function vvSwitch(x) {
  const old = previewQueue[previewPos],
    v = modal.querySelector('video');
  if (!x || !old || old === x || x.node !== old.node || x.kind !== old.kind) return;
  // 切到命中外的库存时，上下条仍沿用原检索范围。
  const list = previewQueue.slice();
  if (!list.includes(x)) list[previewPos] = x;
  if (!v || vvSource(x) !== vvSource(old)) {
    watch(x, list);
  } else {
    previewQueue = list;
    previewPos = list.indexOf(x);
    modal.querySelector('.infoPane').innerHTML = vvInfo(x, v.getAttribute('src'));
    const counter = modal.querySelector('.counter');
    if (counter) counter.textContent = vvCounter(previewPos, list.length, x);
    modal
      .querySelectorAll('.clipStage .arrow')
      .forEach(
        (el) =>
          (el.disabled = el.classList.contains('back') ? previewPos <= 0 : previewPos >= list.length - 1),
      );
    pickStatus();
  }
  modal.querySelector('.vvChoice[aria-pressed="true"]')?.focus({ preventScroll: true });
}

function watch(x, queue = null) {
  if (!x?.demo) return;
  if (workVideoId(x)) return openWorkVideo(x);
  const n = x.node,
    list = queue || videoQueue(x),
    i = list.indexOf(x);
  const src = vvSource(x);
  const sample = featureSample(x);
  const counter = vvCounter(i, list.length, x);
  const arrows =
    list.length > 1
      ? btn('clipPrev', ic('ChevronLeft', 24), 'arrow back', '上一条', i <= 0 ? 'disabled' : '') +
        btn(
          'clipNext',
          ic('ChevronRight', 24),
          'arrow next',
          '下一条',
          i >= list.length - 1 ? 'disabled' : '',
        )
      : '';
  const content = src
    ? '<video playsinline preload="metadata" autoplay controls aria-label="' +
      esc(sample ? previewTitle(x) : full(n) + ' ' + x.kind + (localCatalog ? '预览' : '演示')) +
      '"></video>'
    : vvUnavailable('此文件暂无预览');
  const stage =
    '<div class="stage clipStage">' +
    content +
    (counter ? '<div class="counter">' + counter + '</div>' : '') +
    arrows +
    '</div>';
  const info = '<div class="infoPane">' + vvInfo(x, src) + '</div>';
  openPanel('viewer clipViewer', stage + info);
  previewQueue = list;
  previewPos = i;
  if (!src) return;
  const v = modal.querySelector('video');
  v.defaultMuted = !sample;
  v.muted = !sample;
  v.addEventListener('error', () => {
    if (!v.isConnected || !v.getAttribute('src')) return;
    if (sample) {
      unavailableSamples.add(sample.key);
      // 正片版本可能已切换，沿用当前选择，不把演示来源写回资源。
      return watch(previewQueue[previewPos], previewQueue);
    }
    if (localCatalog) v.outerHTML = vvUnavailable('此文件的预览暂时无法播放');
    else $('.clipStage .counter').textContent = '当前浏览器无法播放，可下载演示片查看';
  });
  v.src = src;
  v.play().catch(() => {});
}
function vvUnavailable(message) {
  return (
    '<div class="noStill" role="status">' +
    ic('Film', 30) +
    '<b>' +
    esc(message) +
    '</b><span>仍可查看资料和选择文件</span></div>'
  );
}
function clipStep(step) {
  const x = previewQueue[previewPos + step];
  if (x) watch(x, previewQueue);
}
