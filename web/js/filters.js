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
  // Preserve the user's operator and distinguish role-derived titles from manually selected ones.
  p.filterHints = terms.filter(t=>t.comparison || t.roleOwner).map(t=>({
    id:termId(t), comparison:t.comparison, roleOwner:t.roleOwner,
  }));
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
