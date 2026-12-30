'use strict';
let previewQueue = [],
  previewPos = -1;
function stopVideo() {
  previewQueue = [];
  previewPos = -1;
  const v = modal.querySelector('video');
  if (!v) return;
  const url = v.getAttribute('src');
  v.onerror = v.onloadedmetadata = null;
  v.pause();
  v.removeAttribute('src');
  v.load();
  if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
}
// 预览与原件地址独立。内网模式只能播放数据包提供的相对路径。
function vvSource(x) {
  if (!localCatalog) return './assets/clips/' + encodeURIComponent(x.previewId || x.id) + '.mp4';
  return typeof x.preview === 'string' && /^\.\/assets\/clips\/[A-Za-z0-9_-]+\.(mp4|webm)$/i.test(x.preview)
    ? x.preview
    : '';
}
// 原件的版本归属于同一集的同一种用途。演示流仅负责预览，勾选始终指向具体文件。
function vvSpec(x) {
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
      ? '命中 ' + available.length + '/' + files.length + ' 版'
      : label;
  const txt = compact ? [clarity, count].filter(Boolean).join(' · ') : '正片版本 · ' + count;
  return btn(
    'vvOpen:' + focus.id,
    esc(txt) + ic('ChevronDown', 14),
    cl,
    '切换正片版本 · ' + full(film.node) + ' · ' + label,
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
  const sample = localCatalog
    ? ''
    : sourceSpec
      ? vvFamily(x).length > 1
        ? '各版本共用 5 秒低清预览，以下为原件规格。'
        : '预览为 5 秒低清演示片，以下为原件规格。'
      : '5 秒低清演示片 · 无声';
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
    ...(!localCatalog ? [['演示片规格', '192 × 108 像素 · MP4']] : []),
    ...(!sourceSpec && x.bytes ? [['演示片大小', fsz(x.bytes)]] : []),
  ];
  const fields = facts
    .map(([a, b]) =>
      a.startsWith('TOS 地址')
        ? '<dt class="tosKey">' + a + '</dt><dd class="tosValue">' + esc(b) + '</dd>'
        : '<dt>' + a + '</dt><dd>' + esc(b) + '</dd>',
    )
    .join('');
  return (
    head(x.kind + (src ? '预览' : '详情')) +
    '<div class="mBody"><div class="location">' +
    links +
    '</div>' +
    vvOptions(x) +
    (sample ? '<div class="sampleNote">' + sample + '</div>' : '') +
    '<dl>' +
    fields +
    '</dl><h3>' +
    (n.lv === 2 ? '单集' : '剧集') +
    '简介</h3><p class="subtle">' +
    esc(n.desc || '暂无简介') +
    '</p></div><div class="mFoot">' +
    check(x, true) +
    (localCatalog ? '' : vvDownload(x, src)) +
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
function vvCounter(index, total) {
  return [total > 1 ? nf(index + 1) + ' / ' + nf(total) : '', localCatalog ? '' : '5 秒低清演示 · 无声']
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
    if (counter) counter.textContent = vvCounter(previewPos, list.length);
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
  const n = x.node,
    list = queue || videoQueue(x),
    i = list.indexOf(x);
  const src = vvSource(x);
  const counter = vvCounter(i, list.length);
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
    ? '<video playsinline muted autoplay controls aria-label="' +
      esc(full(n) + ' ' + x.kind + (localCatalog ? '预览' : '演示')) +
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
  v.defaultMuted = true;
  v.muted = true;
  v.addEventListener('error', () => {
    if (!v.isConnected || !v.getAttribute('src')) return;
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
