'use strict';
let expOpen;
const expUseId = (u) => JSON.stringify([u.id, u.node.key, u.kind]);
const expWhere = (n) => family(n).map(label).join(' / ');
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
function expName(a) {
  return String(a?.name || a?.en || '').trim();
}
function expCast(list) {
  const result = [];
  for (const a of list || []) {
    const name = expName(a);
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
function expPath(n) {
  return expWhere(n);
}
function expCSV(d, matrix = false) {
  const rows = [
    [
      '记录类型',
      '原件编号',
      '用途',
      '剧名',
      '季号',
      '集号',
      '集名',
      '宽（像素）',
      '高（像素）',
      '格式',
      '画质',
      '原件大小（字节）',
      '人物',
      '作品号',
      '季资料号',
      '所属资料号',
      '完整归属',
      '剧演员表',
      '集演员表',
      '单集客串名单',
    ],
  ];
  const withAddress = d.uses.some(expAddress);
  if (withAddress) rows[0].splice(3, 0, 'TOS 地址');
  const lists = new Map();
  function cast(list) {
    if (!list?.length) return '';
    if (!lists.has(list)) lists.set(list, expCastText(list));
    return lists.get(list);
  }
  function add(n, u = {}) {
    const [w, s, e] = family(n);
    const line = [
      u.id ? '文件' : e ? '单集资料' : s ? '季资料' : isMovie(w) ? '电影资料' : '整剧资料',
      u.id,
      u.kind,
      w.name,
      s?.num,
      e?.num,
      e?.name,
      u.w || '',
      u.h || '',
      u.fmt,
      u.quality,
      u.bytes,
      u.person,
      expNodeId(w),
      expNodeId(s),
      expNodeId(n),
      expPath(n),
      cast(w.actors),
      cast(e?.actors),
      cast(e?.guests),
    ];
    if (withAddress) line.splice(3, 0, expAddress(u) || '');
    rows.push(line);
  }
  d.uses.forEach((u) => add(u.node, u));
  d.docs.forEach((n) => add(n));
  rows[0].push('人物编号', '来源', '特殊格式');
  const metadata = [...d.uses, ...d.docs];
  rows
    .slice(1)
    .forEach((r, i) =>
      r.push(metadata[i].personId || '', metadata[i].source || '', metadata[i].edition || ''),
    );
  if (matrix) return rows;
  return '\ufeff' + rows.map((r) => r.map(expQuote).join(',')).join('\r\n');
}
function expJSON(d) {
  const info = Object.create(null),
    files = Object.create(null),
    uses = [];
  for (const [key, n] of d.nodes) {
    const a = family(n);
    info[expNodeId(n)] = {
      ...(!localCatalog && levelData[key]),
      资源类型: isMovie(n) ? '电影' : ['整剧', '季', '集'][a.length - 1],
      名称: n.name || label(n),
      父级资源编号: expNodeId(n.parent),
      季号: a[1]?.num,
      集号: a[2]?.num,
      [isMovie(n) ? '上映日期' : '首播日期']: n.date || undefined,
      所属合集: n.collection?.name,
      时长分钟: n.min || undefined,
      简介: n.desc || undefined,
      题材: n.genres?.length ? n.genres : undefined,
      原名: n.alt || undefined,
      TMDB编号: n.tmdb,
      IMDb编号: n.imdb || undefined,
      [isMovie(n) ? '电影演员表' : '剧演员表']: n.lv === 0 ? expCast(n.actors) : undefined,
      集演员表: n.lv === 2 ? expCast(n.actors) : undefined,
      单集客串名单: n.lv === 2 ? expCast(n.guests) : undefined,
    };
  }
  for (const [id, u] of d.files)
    files[id] = {
      'TOS 地址': expAddress(u),
      宽像素: u.w || undefined,
      高像素: u.h || undefined,
      格式: u.fmt,
      画质: u.quality || undefined,
      特殊格式: u.edition || undefined,
      原件大小字节: u.bytes,
      来源: u.source || undefined,
    };
  for (const u of d.uses) {
    uses.push({
      原件编号: u.id,
      用途: u.kind,
      所属资料号: expNodeId(u.node),
      归属路径: family(u.node).map(expNodeId),
      人物: u.person || undefined,
      人物编号: u.personId || undefined,
    });
  }
  return JSON.stringify(
    {
      范围: d.scope,
      直接选取的资料编号: [...d.direct.values()].map(expNodeId),
      资源资料: info,
      原件信息: files,
      用途明细: uses,
    },
    null,
    2,
  );
}

// 选择与检索分开。每个资料节点、每个文件在一个归属下的一种用途，都有独立的勾选状态。
