'use strict';
const vfKeys = ['type', 'fmt', 'quality', 'edition', 'complete', 'sameEpisode'];
const dimensions = {width:'op', height:'hOp'};
function dimensionTerm(key, value, op) {
  const label = termKinds[key];
  if (!Array.isArray(value)) return { key, text: label + op + value };
  const [min, max] = value;
  const text = min == null ? '≤' + max : max == null ? '≥' + min : min === max ? '=' + min : min + '–' + max;
  return { key, text: label + text, bounds: value };
}
function vfTerms(s) {
  const ts = [];
  for (const [key, op] of Object.entries(dimensions))
    if (s[key]) ts.push(dimensionTerm(key, s[key], s[op]));
  for (const [key, values] of [
    ['quality', s.qualities],
    ['edition', s.editions],
    ['type', s.autoLevel ? [] : s.types],
    ['fmt', s.formats],
  ])
    for (const v of values) ts.push({ key, text: key === 'fmt' ? v.toUpperCase() : v });
  if (s.complete) ts.push({ key: 'complete', text: verLabel(s) });
  if (s.sameEpisode && !actorUnion(s) && s.actorNames.length > 1) ts.push({ key: 'sameEpisode', text: '同集' });
  return ts.concat(fxTerms(s.fx));
}
function vfPlan(terms) {
  // 将题材统一为筛选面板使用的字段。
  terms = normalizedTerms(terms.map(t => {
    if (t.key !== 'genre' || t.unmatched) return t;
    const item = fxIndex().find(it => it.field === 'genre' && it.name === t.text);
    return item ? { key: item.key, text: item.text, relation: t.relation } : t;
  }));
  const groups = relationGroups(terms);
  const useAny = field => groups.get(field)?.mode === 'any' && groups.get(field).indices.length > 1;
  const actorAny = useAny('person'), roleAny = useAny('role');
  const keywords = groups.get('keyword')?.indices.map(i => terms[i]) || [];
  const alternatives = useAny('keyword') ? keywords : [];
  const isWord = (t) => t.key === 'keyword' || t.key === 'csv' || t.exactField || t.unmatched;
  const words = [];
  if (alternatives.length) {
    const rows = uniq(alternatives.flatMap(keywordRows));
    words.push({ term: alternatives[0], terms: alternatives, ...wordTargets(rows) });
  }
  const core = terms.filter((t) => !isWord(t) && !t.bounds && !vfKeys.includes(t.key) && !t.key.startsWith('fx_'));
  // 候选已携带作品标识，不能再用片名反查，否则同名剧、电影会串在一起。
  const isWork = (t) => t.key === 'show' && nodes[t.identity]?.lv === 0;
  const titles = core.filter(isWork).map((t) => nodes[t.identity]);
  const people = [];
  // 第一位演员决定集级范围，追加明确演员后仍要保留原来的先后顺序。
  const canOpenWork = !titles.length && terms.filter(isWord).length === 1;
  for (const term of terms) {
    if (alternatives.includes(term)) continue;
    if (isWord(term)) {
      // 「或」里的空分支不能否决同组其他值。全组都未命中时仍须返回空结果。
      if (term.unmatched && useAny(term.key) &&
          groups.get(term.key).indices.some(i => !terms[i].unmatched)) {
        words.push({ term, inactive: true });
        continue;
      }
      if (term.key === 'person' && term.exactField && actorAny) {
        const names = keywordRows(term).filter(r => r.key === 'person' && r.forms.includes(qnorm(term.text)));
        const matches = names.map(r => r.text);
        people.push(...matches);
        words.push({ term, people: matches });
        continue;
      }
      const word = compileWord(term, canOpenWork, !keywords.includes(term) ||
        (keywords.length === 1 && !core.some(t => t.key === 'person')));
      if (word.person && core.some(t => t.key === 'person' && t.text === word.person)) continue;
      words.push(word);
      if (word.person) people.push(word.person);
      if (word.title) titles.push(nodes[word.title]);
    } else if (term.key === 'person') people.push(term.text);
  }
  const q = termText(core.filter((t) => !isWork(t) && t.key !== 'person'));
  const p = core.length || titles.length || people.length
    ? actorQuery(q, titles, people, {actorAny, roleAny}) : { ...clean(), ids: null };
  if (!p || p.error) return p;
  // 上下限是同一个原件条件，回显、移除时也按一个条件处理。
  for (const term of terms)
    if (term.bounds && Object.hasOwn(dimensions, term.key)) p[term.key] = term.bounds;
  // 零结果时也保留角色原名中的空格和大小写，便于改成「或」继续查找。
  const roles = core.filter(t => t.key === 'role');
  if (roles.length && p.subjects)
    p.subjects = p.subjects.map(v => roles.find(t => qnorm(t.text) === v)?.text || v);
  p.words = words;
  const list = (k) => uniq(terms.filter((t) => !t.unmatched && t.key === k).map((t) => t.text));
  const types = list('type'),
    fmts = list('fmt').map((t) => t.toLowerCase());
  p.qualities = list('quality');
  p.editions = list('edition');
  p.fx = fxFromTerms(terms);
  p.complete = !!list('complete').length;
  p.sameEpisode = !actorAny && !!list('sameEpisode').length && p.actorNames.length > 1;
  p.formats = fmts.length > 1 ? fmts : [];
  p.fmt = fmts.length === 1 ? fmts[0] : '';
  if (types.length || fmts.length || p.width || p.height || verActive(p) || p.fx.runtime || p.fx.director || p.fx.writer) {
    p.types = types.length > 1 ? types : [];
    p.type = types.length === 1 ? types[0] : '全部';
    p.autoLevel = false;
  }
  return p;
}
function vfPicker() {
  const plan = draft.length ? vfPlan(draft) : null;
  const s = plan && !plan.error ? asView(plan, '') : clean();
  const scope = s.node || st.node;
  const originals = (scope ? scope.files : clips).filter((x) => x.kind === '正片');
  const options = (key, selected) => uniq([...originals.map((x) => x[key]).filter(Boolean), ...selected]);
  const qualities = options('quality', s.qualities);
  const editions = options('edition', s.editions);
  const chip = (name, values, checked) =>
    '<div class="vfChoices">' +
    values
      .map(
        (v) =>
          '<label><input type="checkbox" name="' +
          name +
          '" value="' +
          esc(v) +
          '" ' +
          (checked.includes(v) ? 'checked' : '') +
          '><span>' +
          esc(v) +
          '</span></label>',
      )
      .join('') +
    '</div>';
  const row = (label, html) => '<div class="vfRow"><b>' + label + '</b>' + html + '</div>';
  const dim = (key) => {
    const op = dimensions[key], label = termKinds[key], value = s[key];
    const paired = !value || Array.isArray(value);
    const options = ['区间', '≥', '>', '=', '≤', '<'].map(o =>
      '<option' + (o === (paired ? '区间' : s[op]) ? ' selected' : '') + '>' + esc(o) + '</option>').join('');
    return row(label, '<div class="vfNumber"><select id="' + op + '" aria-label="' +
      label + '比较方式">' + options + '</select><input id="' + key + '" type="number" step="any" aria-label="素材' +
      label + '" value="' + (paired ? value?.[0] ?? '' : value) + '">' +
      '<span>至</span><input id="' + key + 'Max" type="number" step="any" placeholder="最大值" aria-label="素材' +
      label + '最大值" value="' + (value?.[1] ?? '') + '"><small>px</small></div>');
  };
  const check = (id, txt) =>
    '<label class="vfToggle"><input id="' +
    id +
    '" type="checkbox" ' +
    (s[id] ? 'checked' : '') +
    '>' +
    txt +
    '</label>';
  const type = s.autoLevel ? [] : s.types.length ? s.types : [s.type];
  const formats = uniq([...DATA.files, ...clips].map((x) => x.fmt?.toUpperCase()).filter(Boolean));
  const sizes = '<div class="vfDims">' + dim('width') + dim('height') + '</div>';
  const sort =
    '<select id="sort" aria-label="排序">' +
    ['默认顺序', '宽度从大到小', '宽度从小到大']
      .map((o) => '<option ' + (st.sort === o ? 'selected' : '') + '>' + o + '</option>')
      .join('') +
    '</select>';
  const block =
    '<section class="vfSection"><h3>资源条件</h3>' +
    row('资源分类', chip('type', displayKinds.slice(1), type)) +
    row(
      '文件格式',
      chip(
        'fmt',
        formats,
        [s.fmt, ...s.formats].map((v) => v.toUpperCase()),
      ),
    ) +
    sizes +
    '</section>' +
    (qualities.length || editions.length || s.complete
      ? '<section class="vfSection"><h3>筛选正片</h3>' +
        (qualities.length ? row('清晰度', chip('quality', qualities, s.qualities)) : '') +
        (editions.length ? row('版本', chip('edition', editions, s.editions)) : '') +
        (scope?.lv !== 2 || s.complete ? check('complete', verLabel(s)) : '') +
        '<p>同一规格满足任一值即可，不同字段须同时满足。筛选不会改变已选清单。</p></section>'
      : '');
  openPanel(
    'pop vfPanel',
    head('条件筛选') +
      '<form id="filters"><div class="mBody">' +
      preciseHTML() +
      block +
      fxHTML() +
      '<div class="vfSort">' +
      row('排序', sort) +
      '</div></div><div class="mFoot"><span role="alert" id="vfError"></span>' +
      btn('vfReset', '重置', 'soft') +
      '<button type="submit" class="primary">应用筛选</button></div></form>',
  );
  fxInit(s);
  preciseInit(draft);
  const f = $('#filters');
  for (const [key, id] of Object.entries(dimensions)) {
    const op = $('#' + id), min = $('#' + key), max = $('#' + key + 'Max');
    op.onchange = () => {
      const paired = op.value === '区间';
      min.placeholder = paired ? '最小值' : '不限';
      max.previousElementSibling.hidden = max.hidden = max.disabled = !paired;
    };
    op.onchange();
  }
  f.onsubmit = (e) => {
    e.preventDefault();
    let fx, precise;
    const alert = $('#vfError');
    const sizes = [];
    try {
      precise = preciseRead();
      fx = fxRead();
      for (const [key, id] of Object.entries(dimensions)) {
        const op = $('#' + id).value, min = $('#' + key), max = $('#' + key + 'Max');
        const values = readBounds(op === '区间' ? [min, max] : [min], [termKinds[key], 1, null, true]);
        if (values) sizes.push(dimensionTerm(key, op === '区间' ? values : values[0], op));
      }
    } catch (err) {
      alert.textContent = err.message;
      return;
    }
    const chosen = (k) => Array.from(f.querySelectorAll('input[name="' + k + '"]:checked'), (el) => el.value);
    const ts = draft.filter(
      (t) => !preciseKeys.has(t.key) && !vfKeys.includes(t.key) && !['width', 'height', 'genre', 'year'].includes(t.key) && !t.key.startsWith('fx_'),
    );
    ts.unshift(...precise);
    const types = chosen('type');
    if (
      (chosen('quality').length || chosen('edition').length || $('#complete')?.checked) &&
      types.length &&
      !types.includes('正片')
    ) {
      alert.textContent = '指定正片版本时，请选择正片或清除资源分类。';
      return;
    }
    for (const k of ['type', 'fmt', 'quality', 'edition'])
      for (const text of chosen(k)) ts.push({ key: k, text });
    if ($('#complete')?.checked) ts.push({ key: 'complete', text: verLabel(s) });
    ts.push(...sizes, ...fxTerms(fx));
    const order = $('#sort').value;
    closePanel();
    searchTerms(ts, order);
  };
  $('#modal [data-act=vfReset]').onclick = () => {
    f.querySelectorAll('input[type=checkbox]').forEach((el) => (el.checked = false));
    for (const [key, id] of Object.entries(dimensions)) {
      $('#' + key).value = $('#' + key + 'Max').value = '';
      $('#' + id).selectedIndex = 0;
      $('#' + id).onchange();
    }
    $('#sort').selectedIndex = 0;
    $('#vfError').textContent = '';
    fxInit({});
    preciseInit(draft.filter(t => t.key === 'keyword'));
  };
}
