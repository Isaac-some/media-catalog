'use strict';
// Keep private directory handles outside the catalog, search/history state and all exports.
let localClipEntries = new Map();

function localClipButton(n, style) {
  if (!localClipEntries.has(n.key)) return '';
  return btn('localPlay:' + n.key, ic('CirclePlay', 16) + '本地片段',
    style + ' localPlay', '播放《' + n.name + '》的本地片段', 'aria-haspopup="dialog"');
}

function localClipSlot(n, style) {
  if (localCatalog || n.lv !== 0) return '';
  return '<span data-local-slot="' + esc(n.key) + '" data-style="' + style + '">' +
    localClipButton(n, style) + '</span>';
}

function initLocalClips() {
  if (localCatalog) return;
  $('#help').insertAdjacentHTML('beforebegin', btn('localClips', '', 'intro clipManager', '',
    'aria-haspopup="dialog" id="clipManager"'));
  updateClipEntries(localClipEntries);
}

function updateClipEntries(entries) {
  localClipEntries = entries;
  const count = entries.size;
  const trigger = $('#clipManager');
  trigger.classList.toggle('connected', count > 0);
  trigger.innerHTML = ic(count ? 'FolderCheck' : 'FolderOpen', 17) + '本地预览' +
    (count ? '<b>' + count + '</b>' : '');
  trigger.title = count ? '已关联 ' + count + ' 部作品，管理本地预览' : '选择本机的片段目录';
  // Leave draft search terms, selection, results and scroll position intact.
  for (const slot of main.querySelectorAll('[data-local-slot]')) {
    slot.innerHTML = localClipButton(nodes[slot.dataset.localSlot], slot.dataset.style);
  }
}

function manageLocalClips(message = '') {
  if (localCatalog) return;
  const count = localClipEntries.size;
  const status = count ? '已关联 ' + count + ' 部作品' : '尚未选择目录';
  openPanel('clipSetup', head('本地预览') +
    '<div class="mBody"><div class="clipBinding">' + ic(count ? 'FolderCheck' : 'FolderOpen', 24) +
    '<div><b id="clipStatus" role="status">' + status + '</b>' +
    '<p>关联后，点作品卡片或详情里的「本地片段」播放。</p></div></div>' +
    '<p>选择 <b>clips</b> 文件夹，里面应有 <b>tv</b> 和 <b>movie</b> 子目录。也可以选择包含清单和视频的数据包根目录。</p>' +
    '<p class="clipPrivacy">' + ic('LockKeyhole', 15) +
    '<span>文件只在本机读取，不上传、不计入库存、不参与导出。刷新页面后需重新选择。</span></p>' +
    '<input type="file" id="clipDirectory" webkitdirectory multiple hidden>' +
    '<p id="clipMessage" role="status">' + esc(message) + '</p></div>' +
    '<div class="mFoot">' +
    (count ? btn('localDetach', '解除关联', 'textBtn') : '') + '<span class="sp"></span>' +
    btn('localPick', ic('FolderOpen', 16) + (count ? '更换目录' : '选择目录'), count ? 'soft' : 'primary') +
    (count ? btn('close', '完成', 'primary') : '') + '</div>');
  const input = $('#clipDirectory');
  input.onchange = () => {
    if (input.files.length) bindClipDirectory(input.files, input);
  };
}

async function pickClipDirectory() {
  const input = $('#clipDirectory');
  if (!input) return;
  if (!window.showDirectoryPicker) return input.click();
  try {
    const directory = await window.showDirectoryPicker({ mode: 'read' });
    if (input.isConnected) await bindClipDirectory(directory, input);
  } catch (err) {
    if (err.name === 'AbortError' || !input.isConnected) return;
    $('#clipMessage').textContent = '浏览器未提供目录访问权限。请重新选择 clips 文件夹。';
    modal.querySelector('[data-act="localPick"]').dataset.act = 'localFallback';
  }
}

async function bindClipDirectory(directory, input) {
  const status = $('#clipStatus');
  status.textContent = '正在核对作品…';
  for (const b of modal.querySelectorAll('.mFoot button')) b.disabled = true;
  try {
    const { entries, skipped } = await matchClipDirectory(directory, works);
    if (!input.isConnected) return;
    updateClipEntries(entries);
    manageLocalClips(skipped ? '有 ' + skipped + ' 条未匹配，已跳过。' : '');
    modal.querySelector('.mFoot .primary').focus();
  } catch (err) {
    if (!input.isConnected) return;
    manageLocalClips((err.constructor === Error ? err.message : '目录读取失败，请检查访问权限。') +
      (localClipEntries.size ? '原来的关联已保留。' : ''));
    $('#clipMessage').classList.add('clipError');
  }
}

async function playLocalClip(n) {
  const entry = localClipEntries.get(n?.key);
  if (!entry) return manageLocalClips('本机未关联这部作品的片段。');
  openPanel('localViewer', head(directoryName(n) + ' · 本地片段') +
    '<div class="localFrame"><video controls playsinline preload="none" aria-label="本地片段"></video></div>' +
    '<div class="mFoot"><div><b id="localSpec">正在打开本地片段…</b>' +
    '<p>仅供核对作品，不计入正片库存或导出清单。</p></div>' +
    onlineEntry(n, 'soft') + '</div>');
  const video = modal.querySelector('video');
  function failed() {
    if (!video.isConnected) return;
    stopVideo();
    video.parentElement.innerHTML = '<p>无法播放本地文件，请检查文件或重新选择目录。</p>' +
      btn('localClips', '重新关联', 'soft');
    $('#localSpec').textContent = '本地片段暂不可用';
  }
  try {
    const file = await entry.getFile();
    if (!video.isConnected) return;
    video.onloadedmetadata = () => {
      if (!video.isConnected) return;
      $('#localSpec').textContent = '本地片段 · ' + Math.round(video.duration * 10) / 10 +
        ' 秒 · ' + video.videoWidth + ' × ' + video.videoHeight;
    };
    video.onerror = failed;
    video.src = URL.createObjectURL(file);
    try {
      await video.play();
    } catch (err) {
      if (err.name === 'NotAllowedError') video.load();
      else if (err.name !== 'AbortError') failed();
    }
  } catch {
    failed();
  }
}
