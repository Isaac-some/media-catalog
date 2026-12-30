'use strict';
let expOpen;
const expUseId = (u) => JSON.stringify([u.id, u.node.key, u.kind]);
// 界面勾选按目录键定位，导出按接入方给出的资料编号关联。
function expNodeId(n) {
  if (!n) return undefined;
  return localCatalog && n.sourceId != null && n.sourceId !== '' ? String(n.sourceId) : n.key;
}
function expAddress(u) {
  if (!localCatalog) return u.tos;
  // 预览路径、带签名链接和本地文件路径均不能代替原件地址。
  return typeof u.tos === 'string' && /^tos:\/\/[^/?#\s]+\/[^?#\r\n]+$/.test(u.tos) ? u.tos : undefined;
}
function expQuote(value) {
  const text = String(value ?? '').replace(/^(?=[\s\uFEFF]*[=+@\-]|[\t\r\n])/, "'");
  return '"' + text.replaceAll('"', '""') + '"';
}
// 每层单独读取名单，剧演员表不向单集继承。角色只跟随原名单中的同一条记录。
function expCast(list) {
  const result = [];
  for (const a of list || []) {
    const name = String(a?.name || a?.en || '').trim();
    if (!name) continue;
    const p = { 姓名: name },
      role = String(a.role ?? '').trim();
    if (role) p.角色 = role;
    if (a.id != null && a.id !== '') p.演员编号 = a.id;
    result.push(p);
  }
  return result.length ? result : undefined;
}
function expCastText(list) {
  return (expCast(list) || []).map((p) => p.姓名 + (p.角色 ? '（' + p.角色 + '）' : '')).join('、');
}

// Compile the selected columns once. A sparse export never builds full rows,
// walks unrequested cast lists, or serializes the source metadata.
const fileFields = {
  'TOS 地址': ['TOS 地址', expAddress],
  '宽（像素）': ['宽像素', u => u.w || undefined],
  '高（像素）': ['高像素', u => u.h || undefined],
  格式: ['格式', u => u.fmt],
  画质: ['画质', u => u.quality || undefined],
  特殊格式: ['特殊格式', u => u.edition || undefined],
  '原件大小（字节）': ['原件大小字节', u => u.bytes],
  来源: ['来源', u => u.source || undefined],
};
function fieldDownload(d, csv) {
  const keys = new Set(fldChosen(d));
  if (!keys.size) throw Error('请至少选择一个字段');
  return csv ? exportRows(d, keys) : exportRecords(d, keys);
}
function exportRows(d, keys) {
  const lists = new Map();
  const cast = list => {
    if (!list?.length) return '';
    if (!lists.has(list)) lists.set(list, expCastText(list));
    return lists.get(list);
  };
  const read = {
    ...fldExtra,
    记录类型: ([w,s,e], u) => u ? '文件' : e ? '单集资料' : s ? '季资料' : isMovie(w) ? '电影资料' : '整剧资料',
    原件编号: (_,u) => u?.id,
    用途: (_,u) => u?.kind,
    剧名: ([w]) => w.name,
    季号: ([,s]) => s?.num,
    集号: ([,,e]) => e?.num,
    集名: ([,,e]) => e?.name,
    人物: (_,u) => u?.person,
    人物编号: (_,u) => u?.personId,
    作品号: ([w]) => expNodeId(w),
    季资料号: ([,s]) => expNodeId(s),
    所属资料号: path => expNodeId(path.at(-1)),
    完整归属: path => path.map(label).join(' / '),
    剧演员表: ([w]) => cast(w.actors),
    集演员表: ([,,e]) => cast(e?.actors),
    单集客串名单: ([,,e]) => cast(e?.guests),
  };
  const cols = [...keys].map(k => read[k] || ((_,u) => u && fileFields[k][1](u)));
  // 日期在电影页面也标明上映含义。CSV 沿用「首播日期」，兼容按列名读取的工作流。
  const lines = [[...keys].map(k => expQuote(k === '首播日期' ? k : fieldLabel(d, k))).join(',')];
  function add(n, u) {
    const path = family(n);
    lines.push(cols.map(get => expQuote(get(path,u))).join(','));
  }
  for (const u of d.uses) add(u.node,u);
  for (const n of d.docs) add(n);
  return '\ufeff' + lines.join('\r\n');
}
function exportRecords(d, keys) {
  const info = Object.create(null), files = Object.create(null);
  // Keep only explicit fields plus the identifiers that join the three tables.
  for (const n of d.nodes.values()) {
    const row = info[expNodeId(n)] = { 父级资源编号: expNodeId(n.parent) };
    const movie = isMovie(n), episode = n.lv === 2;
    if (keys.has('记录类型')) row.资源类型 = movie ? '电影' : ['整剧','季','集'][n.lv];
    if (keys.has(['剧名',null,'集名'][n.lv])) row.名称 = n.name || label(n);
    if (keys.has('季号') && n.lv) row.季号 = episode ? n.parent.num : n.num;
    if (keys.has('集号') && episode) row.集号 = n.num;
    if (keys.has('首播日期') && n.date) row[movie ? '上映日期' : '首播日期'] = n.date;
    if (keys.has(movie ? '电影时长（分钟）' : '单集时长（分钟）') && n.min) row.时长分钟 = n.min;
    if (keys.has('所属合集')) row.所属合集 = n.collection?.name;
    if (keys.has(['剧简介','季简介','单集简介'][n.lv]) && n.desc) row.简介 = n.desc;
    if (keys.has('题材') && n.genres?.length) row.题材 = n.genres;
    if (keys.has('原名') && n.alt) row.原名 = n.alt;
    if (keys.has('TMDB 编号')) row.TMDB编号 = n.tmdb;
    if (keys.has('IMDb 编号') && n.imdb) row.IMDb编号 = n.imdb;
    if (!n.lv && keys.has('剧演员表')) row[movie ? '电影演员表' : '剧演员表'] = expCast(n.actors);
    if (episode && keys.has('集演员表')) row.集演员表 = expCast(n.actors);
    if (episode && keys.has('单集客串名单')) row.单集客串名单 = expCast(n.guests);
    if (keys.has('完整归属') && d.direct.has(n.key)) row.完整归属 = full(n);
  }
  const fields = Object.keys(fileFields).filter(k => keys.has(k)).map(k => fileFields[k]);
  for (const [id, u] of d.files) {
    const row = files[id] = {};
    for (const [field, get] of fields) row[field] = get(u);
  }
  const uses = d.uses.map(u => {
    const row = {原件编号:u.id, 所属资料号:expNodeId(u.node), 归属路径:family(u.node).map(expNodeId)};
    if (keys.has('用途')) row.用途 = u.kind;
    if (keys.has('人物') && u.person) row.人物 = u.person;
    if (keys.has('人物编号') && u.personId) row.人物编号 = u.personId;
    if (keys.has('完整归属')) row.完整归属 = full(u.node);
    return row;
  });
  return JSON.stringify({
    范围: d.scope,
    直接选取的资料编号: d.docs.map(expNodeId),
    资源资料: info,
    原件信息: files,
    用途明细: uses,
  }, null, 2);
}
