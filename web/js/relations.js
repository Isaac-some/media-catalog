'use strict';
// 同一字段共用一个关系。关系跟随这一组词条，不写入候选索引或全局偏好。
const allByDefault = new Set(['person', 'role', 'keyword']);
const fixedAny = new Set(['show', 'type', 'fmt', 'quality', 'edition', 'medium', 'lang', 'status', 'collection']);
// The panel also needs the rule before a second value has been added.
function relationRule(field) {
  const all = allByDefault.has(field);
  return { configurable: all || fxRelationFields.has(field), fixed: fixedAny.has(field), mode: all ? 'all' : 'any' };
}
const relationLabels = { ...fxEnums, ...fxSearch };
const wordCandidates = new WeakMap();
function keywordRows(term) {
  if (!wordCandidates.has(term)) wordCandidates.set(term, textRows(term.text));
  return wordCandidates.get(term);
}
function relationGroups(terms) {
  const groups = new Map();
  const namesOnly = terms.every(t => {
    if (t.key !== 'keyword') return true;
    const rows = keywordRows(t);
    return !t.explicitKeyword && rows.length === 1 && rows[0].key === 'person';
  });
  terms.forEach((term, i) => {
    let field = fxCache?.byKey.get(term.key)?.field || term.key;
    // 纯人名可进入演员组。指定关键词、混合文本、CSV 各自保持原有的检索范围。
    if (field === 'keyword' && namesOnly) field = 'person';
    const { configurable, fixed, mode } = relationRule(field);
    if (!configurable && !fixed) field = 'single-' + i;
    if (!groups.has(field)) groups.set(field, {
      field, indices: [], configurable, mode,
    });
    const group = groups.get(field);
    group.indices.push(i);
    if (configurable && term.relation) group.mode = term.relation;
  });
  return groups;
}
function normalizedTerms(terms, groups = relationGroups(terms)) {
  const result = terms.slice();
  for (const {field, indices, mode, configurable} of groups.values()) {
    const useMode = configurable && indices.length > 1 && mode !== relationRule(field).mode;
    for (const i of indices) {
      if (useMode) {
        if (terms[i].relation !== mode) result[i] = { ...terms[i], relation: mode };
      } else if (terms[i].relation) {
        const { relation, ...term } = terms[i];
        result[i] = term;
      }
    }
  }
  return result;
}
function relationSelect(field, mode, label) {
  const desc = esc(label + '检索关系');
  return '<select class="termRelation' + (field === 'person' ? ' actorRelation' : '') +
    '" data-relation="' + esc(field) + '" aria-label="' + desc +
    '" title="' + desc + '（整组生效）&#10;且 · 全部满足&#10;或 · 满足任一">' +
    '<option value="all"' + (mode === 'all' ? ' selected' : '') + '>且</option>' +
    '<option value="any"' + (mode === 'any' ? ' selected' : '') + '>或</option></select>';
}
function groupedChips(terms, chip) {
  const html = [], groups = relationGroups(terms);
  for (const {field, indices, mode, configurable} of groups.values()) {
    if (html.length) html.push('<span class="termBetween" title="且 · 两侧条件同时满足">且</span>');
    const label = relationLabels[field] || termKinds[field];
    const grouped = groups.size > 1 && indices.length > 1 && mode === 'any';
    if (grouped) html.push('<span class="termBracket" aria-hidden="true">(</span>');
    indices.forEach((i, gap) => {
      if (gap) html.push(configurable ? relationSelect(field, mode, label)
        : '<span class="termFixed" title="' + esc(label) + '满足任一即可">或</span>');
      html.push(chip(terms[i], i));
    });
    if (grouped) html.push('<span class="termBracket" aria-hidden="true">)</span>');
  }
  return html.join('');
}
