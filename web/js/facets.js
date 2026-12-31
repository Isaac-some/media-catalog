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
function fxHTML() {
  return (
    '<details id="fxMore"><summary><strong>更多作品条件</strong><span id="fxCount"></span><span class="fxTeaser">年份、题材、导演、评分、时长等</span>' +
    ic('ChevronDown', 16) +
    '</summary><div id="fxBody"></div></details>'
  );
}
function fxInit(s) {
  const root = $('#fxMore'),
    body = $('#fxBody'),
    state = s?.year ? {year:[+s.year,+s.year], ...s.fx} : s?.fx || {},
    catalog = fxIndex();
  const selected = new Set(
    fxTerms(state)
      .filter((t) => fxCache.byKey.has(t.key))
      .map((t) => t.key),
  );
  const allFields = new Set([...fxRelationFields].filter((field) => fxUsesAll(state, field)));
  root.open = Object.keys(state).length > 0;
  const fxButton = (item) =>
    '<button type="button" class="fxChoice" data-fx="' +
    item.key +
    '" aria-pressed="' +
    selected.has(item.key) +
    '">' +
    esc(item.name) +
    '</button>';
  const fxList = (f) =>
    catalog
      .filter((it) => it.field === f)
      .sort((a, b) => b.refs.size - a.refs.size || a.name.localeCompare(b.name, 'zh-CN'));
  const fxRange = (f, label) =>
    '<div class="fxRange"><b>' +
    label +
    '</b><div>' +
    ['起', '止']
      .map(
        (side, i) =>
          '<input type="number" step="any" data-fx-range="' +
          f +
          '" aria-label="' +
          label +
          side +
          '" placeholder="' +
          (i ? '最大值' : '最小值') +
          '" value="' +
          esc(state[f]?.[i] ?? '') +
          '">',
      )
      .join('<span>至</span>') +
    '</div></div>';
  body.innerHTML =
    '<p class="fxHelp">不同项需同时满足。同一项多选默认「或」，符合任一即可。切换为「且」后需全部符合。</p>' +
    Object.entries(fxEnums)
      .map(
        ([f, label]) =>
          '<div class="fxRow" data-fx-field="' + f + '"><b>' + label + '</b><div>' +
          fxList(f).map(fxButton).join('') + '</div></div>',
      )
      .join('') +
    '<div class="fxGrid">' +
    Object.entries(fxSearch)
      .map(
        ([f, label]) =>
          '<div class="fxLookup" data-fx-field="' +
          f +
          '"><b>' +
          label +
          '</b><div class="fxTags"></div><input type="search" autocomplete="off" aria-label="搜索' +
          label +
          '" placeholder="输入' +
          label +
          (f === 'director' || f === 'writer' ? '姓名' : '名称') +
          '查找"><div class="fxMatches" hidden></div></div>',
      )
      .join('') +
    Object.entries(fxRanges)
      .map(([f, [label]]) => fxRange(f, label))
      .join('') +
    '</div>';
  function fxCount() {
    const n =
      selected.size +
      Object.keys(fxRanges).filter((k) =>
        [...body.querySelectorAll('[data-fx-range="' + k + '"]')].some((el) => el.value !== ''),
      ).length;
    $('#fxCount').textContent = n ? '已选 ' + n + ' 项' : '';
  }
  function fxShowTags() {
    for (const field of body.querySelectorAll('.fxLookup')) {
      field.querySelector('.fxTags').innerHTML = [...selected]
        .map((id) => fxCache.byKey.get(id))
        .filter((x) => x.field === field.dataset.fxField)
        .map(
          (x) =>
            '<button type="button" class="fxChoice" data-fx="' +
            x.key +
            '" aria-pressed="true" aria-label="移除' +
            esc(x.text) +
            '">' +
            esc(x.staffId ? x.text : x.name) +
            ic('X', 12) +
            '</button>',
        )
        .join('');
    }
    for (const row of body.querySelectorAll('[data-fx-field]')) {
      const field = row.dataset.fxField;
      if (!fxRelationFields.has(field)) continue;
      const choices = row.querySelector('div'),
        mode = choices.querySelector('.termRelation');
      if (choices.querySelectorAll('[aria-pressed="true"]').length < 2) {
        mode?.remove();
        allFields.delete(field);
      } else if (!mode) {
        choices.insertAdjacentHTML(
          'afterbegin',
          relationSelect(field, allFields.has(field) ? 'all' : 'any', fxEnums[field] || fxSearch[field]),
        );
      }
    }
    fxCount();
  }
  function fxChoose(id) {
    selected.has(id) ? selected.delete(id) : selected.add(id);
    const btn = body.querySelector('.fxRow [data-fx="' + id + '"]');
    if (btn) btn.setAttribute('aria-pressed', String(selected.has(id)));
    fxShowTags();
  }
  body.onclick = (e) => {
    const b = e.target.closest('[data-fx]');
    if (b) fxChoose(b.dataset.fx);
  };
  body.oninput = fxCount;
  body.onchange = (e) => {
    const field = e.target.dataset.relation;
    if (!fxRelationFields.has(field)) return;
    if (e.target.value === 'all') allFields.add(field);
    else allFields.delete(field);
  };
  body.fxSelection = () => fxFromTerms([...selected].map((key) => ({
    key,
    relation: allFields.has(fxCache.byKey.get(key).field) ? 'all' : 'any',
  })));
  for (const slot of body.querySelectorAll('.fxLookup')) {
    const field = slot.dataset.fxField,
      query = slot.querySelector('input'),
      box = slot.querySelector('.fxMatches'),
      options = fxList(field);
    let limit = 10,
      idx = 0,
      rows = [];
    function fxSuggest() {
      const word = qnorm(query.value);
      rows = word
        ? options
            .filter((x) => !selected.has(x.key) && x.forms.some((v) => v.includes(word)))
            .sort((a, b) => Number(b.forms.includes(word)) - Number(a.forms.includes(word)))
        : [];
      box.hidden = !word;
      box.innerHTML =
        rows
          .slice(0, limit)
          .map(
            (x, i) =>
              '<button type="button" data-fx-index="' +
              i +
              '"><span>' +
              esc(x.staffId ? x.text : x.name) +
              '</span><small>' +
              esc(x.detail) +
              '</small></button>',
          )
          .join('') +
        (rows.length > limit
          ? '<button type="button" class="fxNext">加载更多</button>'
          : !rows.length
            ? '<p>没有匹配的' + fxSearch[field] + '</p>'
            : '');
      idx = 0;
      fxActive(false);
    }
    function fxActive(scroll) {
      box.querySelectorAll('[data-fx-index]').forEach((el, i) => {
        el.classList.toggle('active', i === idx);
        if (scroll && i === idx) el.scrollIntoView({ block: 'nearest' });
      });
    }
    function fxAccept(i) {
      if (!rows[i]) return;
      fxChoose(rows[i].key);
      query.value = '';
      query.focus({ preventScroll: true });
      fxSuggest();
    }
    query.oninput = () => {
      limit = 10;
      fxSuggest();
      box.scrollTop = 0;
    };
    query.onfocus = fxSuggest;
    query.onkeydown = (e) => {
      if (e.isComposing || box.hidden) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        fxAccept(idx);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        query.value = '';
        fxSuggest();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        idx = Math.max(0, Math.min(rows.length - 1, limit - 1, idx + (e.key === 'ArrowDown' ? 1 : -1)));
        fxActive(true);
      }
    };
    slot.onfocusout = (e) => {
      if (!slot.contains(e.relatedTarget)) box.hidden = true;
    };
    box.onclick = (e) => {
      const opt = e.target.closest('[data-fx-index]');
      if (opt) fxAccept(+opt.dataset.fxIndex);
      else if (e.target.closest('.fxNext')) {
        const old = box.scrollTop;
        limit += 10;
        query.focus({ preventScroll: true });
        fxSuggest();
        box.scrollTop = old;
      }
    };
  }
  fxShowTags();
}
// 各数值字段共用同一组边界规则。空白不限制该端，两端相同表示精确值。
function readBounds(fields, [label, min, max, integer]) {
  function error(el, message) {
    const more = el.closest('details');
    if (more) more.open = true;
    el.focus();
    throw Error(message);
  }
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
function fxRead() {
  const body = $('#fxBody');
  if (!body) return {};
  const result = body.fxSelection();
  function fxError(el, text) {
    $('#fxMore').open = true;
    el.focus();
    throw Error(text);
  }
  for (const q of body.querySelectorAll('.fxLookup input'))
    if (q.value.trim())
      fxError(q, '请在候选列表中选取' + fxSearch[q.closest('.fxLookup').dataset.fxField] + '，或清空输入。');
  for (const [f, rules] of Object.entries(fxRanges)) {
    const values = readBounds([...body.querySelectorAll('[data-fx-range="' + f + '"]')], rules);
    if (values) result[f] = values;
  }
  return result;
}

// 正片的集数按目录核对，文件规格必须来自同一条原件记录。
