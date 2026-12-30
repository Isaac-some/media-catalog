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
}
let fldSaved = new Set(),
  fldDraft,
  fldListPosition = 0;
function fieldLabel(d, name) {
  if (!Array.from(d.nodes.values()).some(isMovie)) return name;
  return ({剧名:'作品名', 剧演员表:'作品演员表', 首播日期:'首播或上映日期'})[name] || name;
}
function fldOptions(d) {
  const movies = Array.from(d.nodes.values()).some(isMovie);
  const address = d.uses.some(expAddress);
  return fldGroups.map(([group, names]) => [
    group,
    names.filter((k) => (movies || !(k in movieFields)) && (address || k !== 'TOS 地址') && (k !== '特殊格式' || d.uses.some((u) => u.edition))),
  ]);
}
function fldChosen(d, settings = fldSaved) {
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
function fldRefresh() {
  const picked = new Set(fldChosen(expOpen, fldDraft));
  const groups = fldOptions(expOpen);
  $$('.fldPanel [data-fld]').forEach((el) => (el.checked = picked.has(el.dataset.fld)));
  $$('.fldPanel [data-fgroup]').forEach((el) => {
    const list = groups[+el.dataset.fgroup][1],
      n = list.filter((k) => picked.has(k)).length;
    el.checked = n === list.length;
    el.indeterminate = n > 0 && !el.checked;
  });
  $('#fldCount').textContent = '已选 ' + picked.size + ' / ' + groups.flatMap((g) => g[1]).length + ' 列';
  $('#fldSave').disabled = !picked.size;
  $('#fldPreview').textContent = picked.size
    ? [...picked].slice(0, 5).map(k => fieldLabel(expOpen, k)).join('、') + (picked.size > 5 ? ' 等 ' + picked.size + ' 列' : '')
    : '请至少勾选一个字段';
  $('#fldPreview').title = [...picked].map(k => fieldLabel(expOpen, k)).join('、');
}
function fldOpen() {
  fldListPosition = $('.selDrawer .mBody')?.scrollTop || 0;
  fldDraft = new Set(fldChosen(expOpen));
  const groups = fldOptions(expOpen)
    .map(
      ([group, list], i) =>
        '<section><label class="fldGroup"><input type="checkbox" data-fgroup="' +
        i +
        '">' +
        group +
        '</label><div class="fldGrid">' +
        list.map((k) => '<label><input type="checkbox" data-fld="' + k + '">' + fieldLabel(expOpen,k) + '</label>').join('') +
        '</div></section>',
    )
    .join('');
  const bar =
    '<div class="fldBar"><div class="between"><b id="fldCount" aria-live="polite"></b><div>' +
    btn('fldAll', '全选', 'textBtn') +
    btn('fldNone', '清空', 'textBtn') +
    '</div></div><p class="fldHint">鼠标悬停在字段上，可查看中文名和英文原名。</p></div>';
  const footer =
    '<div class="mFoot"><div class="fldCaption"><b id="fldPreview"></b><p id="fldNote">CSV 只导出勾选的列。伴随 JSON 还会保留关联编号。</p></div><div class="fldButtons">' +
    btn('fldCancel', '取消', 'soft') +
    btn('fldSave', '确认字段', 'primary', '', 'id="fldSave"') +
    '</div></div>';
  openPanel(
    'drawer fldPanel',
    head('选择导出字段').replace('data-act="close"', 'data-act="fldBack"') +
      bar +
      '<div class="mBody">' +
      groups +
      '</div>' +
      footer +
      '<div id="fldTip" role="tooltip" hidden></div>',
  );
  fldHints();
  $('.fldPanel .mBody').onchange = (ev) => {
    const el = ev.target;
    const list = el.dataset.fld ? [el.dataset.fld] : fldOptions(expOpen)[+el.dataset.fgroup][1];
    list.forEach((k) => (el.checked ? fldDraft.add(k) : fldDraft.delete(k)));
    fldRefresh();
  };
  fldRefresh();
}
function fieldAction(a, p) {
  if (a === 'fldOpen') {
    fldOpen();
    return true;
  }
  if (a === 'fldSave' || a === 'fldCancel' || a === 'fldBack') {
    if (a === 'fldSave') {
      if (!fldChosen(expOpen, fldDraft).length) return true;
      fldSaved = new Set(fldChosen(expOpen, fldDraft));
    }
    drawExport(fldListPosition);
    return true;
  }
  const options = fldOptions(expOpen).flatMap((g) => g[1]);
  switch (a) {
    case 'fldAll':
      fldDraft = new Set(options);
      break;
    case 'fldNone':
      fldDraft = new Set();
      break;
    default:
      return false;
  }
  fldRefresh();
  return true;
}
function fieldDownload(d, csv) {
  const keys = new Set(fldChosen(d));
  if (!keys.size) throw Error('请至少选择一个字段');
  if (csv) {
    const [head, ...rows] = expCSV(d, true);
    const columns = [...keys]
      .filter((k) => !(k in fldExtra))
      .map((label) => ({ label, i: head.indexOf(label) }));
    const extra = Object.keys(fldExtra).filter((k) => keys.has(k));
    const labels = [...columns.map((c) => fieldLabel(d,c.label)), ...extra];
    const lines = rows.map((r, i) => {
      const path = family(i < d.uses.length ? d.uses[i].node : d.docs[i - d.uses.length]);
      return [...columns.map((c) => r[c.i]), ...extra.map((k) => fldExtra[k](path))];
    });
    return '\ufeff' + [labels, ...lines].map((line) => line.map(expQuote).join(',')).join('\r\n');
  }
  // 自定义导出只从白名单取值，防止原始来源对象中夹带未选字段。
  const raw = JSON.parse(expJSON(d)),
    records = Object.create(null),
    files = Object.create(null);
  function pick(item, map) {
    const result = {};
    for (const [k, label] of Object.entries(map)) if (label === true || keys.has(label)) result[k] = item[k];
    return result;
  }
  for (const n of d.nodes.values()) {
    const id = expNodeId(n), item = raw.资源资料[id];
    records[id] = pick(item, {
      父级资源编号: true,
      资源类型: '记录类型',
      名称: ['剧名', null, '集名'][n.lv],
      季号: '季号',
      集号: '集号',
      首播日期: '首播日期',
      上映日期: '首播日期',
      时长分钟: isMovie(n) ? '电影时长（分钟）' : '单集时长（分钟）',
      所属合集: '所属合集',
      简介: ['剧简介', '季简介', '单集简介'][n.lv],
      题材: '题材',
      原名: '原名',
      TMDB编号: 'TMDB 编号',
      IMDb编号: 'IMDb 编号',
      剧演员表: '剧演员表',
      电影演员表: '剧演员表',
      集演员表: '集演员表',
      单集客串名单: '单集客串名单',
    });
    if (keys.has('完整归属') && d.direct.has(n.key)) records[id].完整归属 = expPath(n);
  }
  for (const [id, item] of Object.entries(raw.原件信息))
    files[id] = pick(item, {
      'TOS 地址': 'TOS 地址',
      宽像素: '宽（像素）',
      高像素: '高（像素）',
      格式: '格式',
      画质: '画质',
      特殊格式: '特殊格式',
      原件大小字节: '原件大小（字节）',
      来源: '来源',
    });
  const uses = raw.用途明细.map((u, i) => {
    const item = pick(u, {
      原件编号: true,
      所属资料号: true,
      归属路径: true,
      用途: '用途',
      人物: '人物',
      人物编号: '人物编号',
    });
    if (keys.has('完整归属')) item.完整归属 = expPath(d.uses[i].node);
    return item;
  });
  return JSON.stringify(
    {
      范围: raw.范围,
      直接选取的资料编号: raw.直接选取的资料编号,
      资源资料: records,
      原件信息: files,
      用途明细: uses,
    },
    null,
    2,
  );
}
