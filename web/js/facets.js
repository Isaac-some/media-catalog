'use strict';
const fxEnums = { medium: '作品类型', genre: '题材', area: '出品地区', lang: '原始语言', spoken: '对白语言', status: '播出状态' };
const fxSearch = { network: '播出平台', company: '制作公司', director: '导演', writer: '编剧', collection: '电影合集' };
const fxRelationFields = new Set(['genre', 'area', 'spoken', 'network', 'company', 'director', 'writer']);
const fxUsesAll = (fx, field) =>
  fxRelationFields.has(field) && fx[field]?.length > 1 && fx.allFields?.includes(field);
const fxRanges = {
  year: ['首播或上映年份', 1, 9999, true],
  rating: ['TMDB 作品评分', 0, 10, false],
  runtime: ['电影或单集时长（分钟）', 1, null, true],
  episodes: ['全剧总集数', 1, null, true],
};
let fxCache;
function fxIndex() {
  if (fxCache) return fxCache.list;
  const list = [],
    ids = new Map(),
    byKey = new Map(),
    labels = { ...fxEnums, ...fxSearch };
  function fxAdd(field, name, node, staff) {
    if (!name) return;
    const kind = staff ? ['作品', '分季', '单集'][node.lv] + labels[field] : labels[field];
    const collection = field === 'collection' ? node.collection : null;
    const code = field + '|' + node.lv + '|' + (staff?.人物编号 || collection?.id || name);
    let item = ids.get(code);
    if (!item) {
      const key = 'fx_' + field + '_' + list.length;
      item = {
        key,
        fxValue: key,
        text: field === 'medium' ? name : kind + ' · ' + name,
        alias: [name, kind + name],
        refs: new Set(),
        field,
        name,
        kind,
        staffId: staff?.人物编号,
        owners: new Set(),
      };
      ids.set(code, item);
      byKey.set(key, item);
      list.push(item);
    }
    if (staff)
      item.alias = uniq([...item.alias, name, staff.原文姓名, String(staff.人物编号 || '')].filter(Boolean));
    if (collection)
      item.alias = uniq([...item.alias, collection.originalName, collection.id && '合集' + collection.id].filter(Boolean));
    item.refs.add(node.show.key);
    item.owners.add(node.key);
  }
  for (const w of works) {
    const info = tm(w);
    fxAdd('medium', w.kind === '电影' ? '电影' : '电视剧', w);
    fxAdd('collection', w.collection?.name, w);
    for (const f of ['genre', 'area', 'lang', 'spoken', 'status', 'network', 'company']) {
      const vals = f === 'genre' ? w.genres : info[labels[f]];
      for (const value of Array.isArray(vals) ? vals : [vals]) fxAdd(f, value, w);
    }
    for (const n of w.deep)
      if (n.isNode) {
        for (const p of tm(n).工作人员 || []) {
          const field = p.职务 === '导演' ? 'director' : p.职务 === '编剧' ? 'writer' : '';
          if (field) fxAdd(field, p.姓名 || p.原文姓名, n, p);
        }
      }
  }
  const names = new Set(),
    dup = new Set();
  for (const it of list) {
    if (names.has(it.text)) dup.add(it.text);
    names.add(it.text);
  }
  for (const it of list) {
    if (dup.has(it.text) && it.staffId) it.text += '（' + it.staffId + '）';
    it.forms = uniq([it.text, ...it.alias].map(qnorm));
    it.identity = it.key;
    it.detail = [...it.refs]
      .slice(0, 2)
      .map((id) => nodes[id].name)
      .join('、');
  }
  fxCache = { list, byKey };
  return list;
}
function fxMatch(n, fx) {
  if (!fx) return true;
  const w = n.show;
  for (const key in fx) {
    if (key === 'allFields') continue;
    const values = fx[key];
    if (fxRanges[key]) {
      const x =
        key === 'year'
          ? Number(w.date?.slice(0, 4))
          : key === 'runtime'
            ? (n.lv === 2 || n.kind === '电影') && n.min
            : tm(w)[key === 'rating' ? '评分' : '总集数'];
      if (!inBounds(x, values)) return false;
    } else {
      if (!fxCache) fxIndex();
      if (
        !values[fxUsesAll(fx, key) ? 'every' : 'some']((id) => {
          const set = fxCache.byKey.get(id)?.owners;
          return set && (set.has(n.key) || set.has(w.key) || (n.lv === 2 && set.has(n.parent.key)));
        })
      )
        return false;
    }
  }
  return true;
}
// 片单不要求有文件。单集条件须在同一条归属链上成立，不能拼接不同集的导演、编剧或时长。
function fxWorkMatch(w, s) {
  const fx = s.fx;
  const part = s.seasonNo != null || s.episodeNo != null || s.sameEpisode || s.node?.lv;
  if (!part && fxMatch(w, fx)) return true;
  if (!part && !fx.director && !fx.writer && !fx.runtime) return false;
  return w.children.some(season => season.children.some(ep =>
    contains(s.node, ep) && matchesPart(ep, s) && fxMatch(ep, fx) &&
    (s.inventory || !s.actorNames.length || (scopeEligible(ep, s) &&
      (!s.sameEpisode || s.actorNames.every(a => hasDirect(ep, a)))))));
}
function fxTerms(fx) {
  if (!fxCache) fxIndex();
  const out = [];
  for (const [field, value] of Object.entries(fx || {})) {
    if (field === 'allFields') continue;
    if (fxRanges[field]) {
      const [a, b] = value,
        txt = a == null ? '≤' + b : b == null ? '≥' + a : a === b ? String(a) : a + '–' + b;
      out.push({ key: 'fx_' + field, text: fxRanges[field][0] + ' · ' + txt, fxValue: [a, b] });
    } else {
      const relation = fxUsesAll(fx, field) ? { relation: 'all' } : {};
      for (const id of value) {
        const item = fxCache.byKey.get(id);
        if (item) out.push({ key: id, fxValue: id, text: item.text, ...relation });
      }
    }
  }
  return out;
}
function fxFromTerms(ts) {
  if (!fxCache) fxIndex();
  const result = {},
    allFields = new Set();
  for (const t of ts) {
    if (!t.key?.startsWith('fx_')) continue;
    const range = t.key.slice(3),
      item = fxCache.byKey.get(t.key);
    if (fxRanges[range] && Array.isArray(t.fxValue)) result[range] = t.fxValue.slice();
    else if (item) {
      result[item.field] = uniq([...(result[item.field] || []), item.key]);
      if (t.relation === 'all' && fxRelationFields.has(item.field)) allFields.add(item.field);
    }
  }
  const active = [...allFields].filter((field) => result[field].length > 1);
  if (active.length) result.allFields = active;
  return result;
}
function fxRemove(fx, key) {
  return fxFromTerms(fxTerms(fx).filter((t) => t.key !== key));
}
// 各数值字段共用同一组边界规则。空白不限制该端，两端相同表示精确值。
function readBounds(fields, [label, min, max, integer], focus = true) {
  function error(el, message) {
    if (focus) el.focus();
    throw Error(message);
  }
  for (const el of fields) if (el.validity?.badInput) error(el, label + "请填写有效数值。");
  const values = fields.map((el) => (el.value === '' ? null : +el.value));
  values.forEach((v, i) => {
    if (v != null && (v < min || (max != null && v > max) || (integer && !Number.isInteger(v))))
      error(fields[i], '请检查' + label + '，范围为 ' + min +
        (max != null ? '–' + max : ' 及以上') + (integer ? '，仅限整数' : '') + '。');
  });
  if (values.every((v) => v == null)) return null;
  if (values.every((v) => v != null) && values[0] > values[1])
    error(fields[0], label + '的最小值不能大于最大值。');
  return values;
}
