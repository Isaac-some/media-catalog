// 影视库原型，三种浏览方式共用同一个筛选状态。入口可使用 ?variant=A、B、C。
'use strict';
const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
const ic = (k, w = 18) =>
  `<svg class="ic" aria-hidden="true" width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[k] || ''}</svg>`;
// Image URLs are relative to the document, including on GitHub Pages.
const img = (id, cl = '', big = false) => {
  const src = (big && BIG[id]) || IMAGES[id];
  return src ? `<img loading="lazy" decoding="async" src="${esc(src)}" class="${esc(cl)}" alt="">` : '';
};
const btn = (a, label, cl = '', title = '', more = '') =>
  `<button type="button" class="${cl}" data-act="${esc(a)}" ${title ? `title="${esc(title)}" aria-label="${esc(title)}"` : ''} ${more}>${label}</button>`;
const fsz = (n) => (n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : (n / 1024).toFixed(1) + ' KB');
function openPanel(cl, html) {
  stopVideo();
  showPopup(false);
  if (!modal.open) focusBefore = document.activeElement;
  modal.className = cl;
  modal.innerHTML = html;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  pickStatus();
}
const closeBtn = () => btn('close', ic('X', 20), 'iBtn close', '关闭');
const head = (title) => `<div class="mHead"><h2>${esc(title)}</h2>${closeBtn()}</div>`;
function closePanel() {
  stopVideo();
  modal.close();
  modalBack = '';
  modal.innerHTML = '';
  if (focusBefore?.isConnected) focusBefore.focus({ preventScroll: true });
}
// 独立预览。分层聚合、命中平铺和明细列表共用同一份结果。
