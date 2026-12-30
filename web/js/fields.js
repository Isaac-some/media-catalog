'use strict';
const movieFields = {
  '电影时长（分钟）': ([w]) => isMovie(w) ? w.min : undefined,
  所属合集: ([w]) => w.collection?.name,
};
const fldExtra = {
  ...movieFields,
  剧简介: ([w]) => w.desc,
  季简介: ([w, s]) => s?.desc,
  单集简介: ([w, s, e]) => e?.desc,
  首播日期: (a) => a.at(-1).date,
  '单集时长（分钟）': (a) => a[2]?.min,
  题材: ([w]) => w.genres?.join('、'),
  原名: (a) => a.at(-1).alt,
  'TMDB 编号': (a) => a.at(-1).tmdb,
  'IMDb 编号': (a) => a.at(-1).imdb,
};
const fldGroups = [
  ['作品与归属', ['剧名', '季号', '集号', '集名', '完整归属', '记录类型']],
  [
    '文件与规格',
    [
      '原件编号',
      '用途',
      'TOS 地址',
      '格式',
      '宽（像素）',
      '高（像素）',
      '画质',
      '特殊格式',
      '原件大小（字节）',
      '来源',
    ],
  ],
  ['演职员与人物', ['剧演员表', '集演员表', '单集客串名单', '人物', '人物编号']],
  ['资料编号', ['作品号', '季资料号', '所属资料号']],
  ['补充资料', Object.keys(fldExtra)],
];
// 原名与采集字段表、入库文件明细对应。组合列展示构成，不为它们另起源字段名。
const fldNames = {
  剧名: { 剧: 'name', 电影: 'title' },
  季号: { 季: 'Season_season_number', 集: 'Episode_season_number', 文件明细: 'season_num' },
  集号: { 集: 'Episode_episode_number', 文件明细: 'episode_num' },
  集名: { 集: 'Episode_name' },
  完整归属: { 拼接生成: 'name + season_num + episode_num + Episode_name' },
  记录类型: { 按文件和资料层级判断: 'file_rowkey + info_level' },
  原件编号: { 文件明细: 'file_rowkey', '图片、视频': 'rowkey' },
  用途: { 文件明细: 'resource_role' },
  'TOS 地址': { 视频: 'video_tos_path', 文件明细: 'tos_path' },
  格式: { 图片: 'image_format', 视频: 'video_format', 文件明细: 'format' },
  '宽（像素）': { 图片: 'image_width', 视频: 'video_width', 文件明细: 'width' },
  '高（像素）': { 图片: 'image_height', 视频: 'video_height', 文件明细: 'height' },
  画质: { 视频: 'resolution', 文件明细: 'quality' },
  特殊格式: { 文件明细: 'extra_json.special_format' },
  '原件大小（字节）': { 图片: 'image_size', 视频: 'video_file_size', 文件明细: 'filesize' },
  来源: { 原型标注: 'source' },
  剧演员表: { 电影: 'credits.cast', 剧: 'credits.cast' },
  集演员表: { 集: 'Episode_cast' },
  单集客串名单: { 集: 'Episode_guest_stars' },
  人物: { 人物关系: 'person' },
  人物编号: { 人物关系: 'person_id' },
  作品号: { 文件明细: 'work_id' },
  季资料号: { 季: 'rowkey' },
  所属资料号: { 文件明细: 'info_rowkey' },
  剧简介: { 剧: 'overview' },
  季简介: { 季: 'Season_overview' },
  单集简介: { 集: 'Episode_overview' },
  首播日期: { 电影: 'release_date', 剧: 'first_air_date', 季: 'Season_air_date', 集: 'Episode_air_date' },
  '单集时长（分钟）': { 集: 'Episode_runtime' },
  题材: { 剧: 'genres[].name' },
  原名: { 剧: 'original_name', 电影: 'original_title' },
  '电影时长（分钟）': { 电影: 'runtime' },
  所属合集: { 电影: 'belongs_to_collection.name' },
  'TMDB 编号': { 剧: 'tmdbid', 季: 'Season_id', 集: 'Episode_id' },
  'IMDb 编号': { 字段表: 'imdbid', IMDb: 'tconst' },
};
function fldHints() {
  const tip = $('#fldTip'),
    body = $('.fldPanel .mBody');
  let current;
  function hide() {
    if (current) current.removeAttribute('aria-describedby');
    current = null;
    tip.hidden = true;
  }
  function show(input) {
    hide();
    current = input;
    const name = input.dataset.fld;
    tip.innerHTML =
      '<b>' +
      fieldLabel(expOpen, name) +
      '</b>' +
      Object.entries(fldNames[name])
        .map(([from, key]) => '<div><span>' + from + '</span><code>' + key + '</code></div>')
        .join('');
    tip.hidden = false;
    const panel = modal.getBoundingClientRect(),
      box = input.parentElement.getBoundingClientRect();
    const left = box.left - panel.left - 10,
      above = box.top - panel.top - tip.offsetHeight - 6;
    tip.style.left = Math.max(10, Math.min(left, modal.clientWidth - tip.offsetWidth - 10)) + 'px';
    tip.style.top = (above >= 8 ? above : box.bottom - panel.top + 6) + 'px';
    input.setAttribute('aria-describedby', 'fldTip');
  }
  for (const input of body.querySelectorAll('[data-fld]')) {
    const label = input.parentElement;
    label.onmouseenter = () => show(input);
    label.onmouseleave = () => {
      if (current === input) hide();
    };
    input.onfocus = () => {
      if (input.matches(':focus-visible')) show(input);
    };
    input.onblur = () => {
      if (current === input) hide();
    };
  }
  body.onscroll = () => {
    if (!current) return;
    if (current.parentElement.matches(':hover') || current.matches(':focus-visible')) show(current);
    else hide();
  };
  return hide;
}
let fldSaved = new Set(),
  fldDraft,
  fldListPosition = 0;
function fieldLabel(d, name) {
  const label = ({剧名:'作品名', 剧演员表:'作品演员表', 首播日期:'首播或上映日期'})[name];
  return label && Array.from(d.nodes.values()).some(isMovie) ? label : name;
}
function fldOptions(d) {
  const movies = Array.from(d.nodes.values()).some(isMovie);
  const address = d.uses.some(expAddress);
  const edition = d.uses.some((u) => u.edition);
  return fldGroups.map(([group, names]) => [
    group,
    names.filter((k) => (movies || !(k in movieFields)) && (address || k !== 'TOS 地址') && (edition || k !== '特殊格式')),
  ]);
}
function fldChosen(d, settings = d.fields ?? fldSaved) {
  return fldOptions(d)
    .flatMap((g) => g[1])
    .filter((k) => settings.has(k));
}
function fieldsReady(d) {
  return fldChosen(d).length > 0;
}
function fieldLauncher(d) {
  const names = fldChosen(d);
  return btn(
    'fldOpen',
    ic('SlidersHorizontal', 16) +
      '<b>选择导出字段</b><span>' +
      (names.length ? '已选 ' + names.length + ' 列' : '请先选择') +
      '</span>' +
      ic('ChevronRight', 15),
    'fldLauncher',
  );
}
// 搜索只控制可见项。全选、清空与组勾选都使用同一批可见字段。
const fldTerm = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
function fldVisible(root = modal) {
  return Array.from(root.querySelectorAll('.fldGrid label:not([hidden]) [data-fld]'));
}
function fldToggle(inputs, checked) {
  for (const {dataset: {fld}} of inputs) {
    if (checked) fldDraft.add(fld);
    else fldDraft.delete(fld);
  }
  fldRefresh();
}
function fldRefresh() {
  const query = fldTerm($('#fldSearch').value);
  const inputs = $$('.fldPanel [data-fld]');
  const picked = [];
  for (const input of inputs) {
    input.parentElement.hidden = !input.dataset.search.includes(query);
    input.checked = fldDraft.has(input.dataset.fld);
    if (input.checked) picked.push(input.parentElement.textContent);
  }
  let shown = 0, selected = 0;
  for (const section of $$('.fldPanel section')) {
    const visible = fldVisible(section);
    section.hidden = !visible.length;
    if (section.hidden) continue;
    const group = section.querySelector('[data-fgroup]');
    const n = visible.filter(input => input.checked).length;
    group.checked = n === visible.length;
    group.indeterminate = n > 0 && !group.checked;
    section.querySelector('small').textContent = n + ' / ' + visible.length;
    section.querySelector('button').hidden = n === 0;
    shown += visible.length;
    selected += n;
  }
  $('#fldCount').textContent = '已选 ' + picked.length + ' / ' + inputs.length + ' 列';
  $('#fldHint').textContent = query
    ? '匹配 ' + shown + ' 列，已选 ' + selected + ' 列。全选和清空只影响匹配的字段。'
    : '勾选组名可全选本组。鼠标悬停在字段上可查看中文名和英文原名。';
  $('#fldEmpty').hidden = shown !== 0;
  $('.fldPanel [data-act="fldClearSearch"]').hidden = !$('#fldSearch').value;
  $('.fldPanel [data-act="fldAll"]').disabled = !shown;
  $('.fldPanel [data-act="fldNone"]').disabled = !shown;
  $('#fldSave').disabled = !picked.length;
  $('#fldPreview').textContent = picked.length
    ? picked.slice(0, 5).join('、') + (picked.length > 5 ? ' 等 ' + picked.length + ' 列' : '')
    : '请至少勾选一个字段';
  $('#fldPreview').title = picked.join('、');
}
function fldOpen() {
  fldListPosition = $('.selDrawer .mBody')?.scrollTop || 0;
  fldDraft = new Set(fldChosen(expOpen));
  const groups = fldOptions(expOpen).map(([group, list], i) => {
    const fields = list.map(k => {
      const label = fieldLabel(expOpen, k);
      const search = [group, k, label, ...Object.values(fldNames[k])].map(fldTerm).join(' ');
      return '<label><input type="checkbox" data-fld="' + k + '" data-search="' + esc(search) + '">' + label + '</label>';
    }).join('');
    return '<section><div class="between"><label class="fldGroup"><input type="checkbox" data-fgroup="' +
      i + '">' + group + '<small></small></label>' +
      btn('fldGroupNone:' + i, '清空本组', 'textBtn', '清空「' + group + '」中显示的字段') +
      '</div><div class="fldGrid">' + fields + '</div></section>';
  }).join('');
  const bar =
    '<div class="fldBar"><div class="fldFind">' + ic('Search', 16) +
    '<input id="fldSearch" aria-label="搜索导出字段" placeholder="搜索分组、中文名或英文原名，如画质、resolution" autocomplete="off">' +
    btn('fldClearSearch', ic('X', 15), 'iBtn', '清除字段搜索') +
    '</div><div class="between"><b id="fldCount" aria-live="polite"></b><div>' +
    btn('fldAll', '全选', 'textBtn') +
    btn('fldNone', '清空', 'textBtn') +
    '</div></div><p id="fldHint" class="fldHint" aria-live="polite"></p></div>';
  const footer =
    '<div class="mFoot"><div class="fldCaption"><b id="fldPreview"></b><p id="fldNote">CSV 只导出勾选的列。伴随 JSON 另保留清单范围、资料和原件编号，以及它们的归属关系。</p></div><div class="fldButtons">' +
    btn('fldCancel', '取消', 'soft') +
    btn('fldSave', '确认字段', 'primary', '', 'id="fldSave"') +
    '</div></div>';
  openPanel(
    'drawer fldPanel',
    head('选择导出字段').replace('data-act="close"', 'data-act="fldBack"') +
      bar +
      '<div class="mBody">' +
      groups +
      '<p id="fldEmpty" hidden>没有匹配的字段，请更换关键词或清除搜索。</p></div>' +
      footer +
      '<div id="fldTip" role="tooltip" hidden></div>',
  );
  const hideTip = fldHints();
  const body = $('.fldPanel .mBody');
  $('#fldSearch').oninput = () => {
    hideTip();
    body.scrollTop = 0;
    fldRefresh();
  };
  body.onchange = ({target}) => {
    fldToggle(target.dataset.fld ? [target] : fldVisible(target.closest('section')), target.checked);
  };
  fldRefresh();
  $('#fldSearch').focus();
}
function fieldAction(a, p) {
  if (a === 'fldOpen') {
    fldOpen();
  } else if (a === 'fldSave' || a === 'fldCancel' || a === 'fldBack') {
    if (a === 'fldSave') {
      const fields = fldChosen(expOpen, fldDraft);
      if (!fields.length) return true;
      exportDraft.fields = fldSaved = new Set(fields);
    }
    drawExport(fldListPosition);
    $('.fldLauncher')?.focus({preventScroll:true});
  } else if (a === 'fldClearSearch') {
    const search = $('#fldSearch');
    search.value = '';
    search.oninput();
    search.focus();
  } else if (a === 'fldGroupNone') {
    fldToggle(fldVisible($('[data-fgroup="' + p + '"]').closest('section')), false);
  } else if (a === 'fldAll' || a === 'fldNone') {
    fldToggle(fldVisible(), a === 'fldAll');
  } else return false;
  return true;
}
