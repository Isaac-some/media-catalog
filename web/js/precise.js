'use strict';
// Candidates are immutable catalog records. Store only the returned selection
// in the filter draft, never mutate the shared index with UI state.
const preciseFields = {
  '': '全部字段', person: '演员', show: '片名', role: '角色', episodeTitle: '集名',
  season: '季号', episode: '集号', file: '原件编号', work: '作品号', tmdb: 'TMDB 编号', imdb: 'IMDb 编号',
  ...fxSearch,
};
const preciseLookups = new Set(['person','show','role','episodeTitle','file']);
const precisePageSize = 10;
const preciseSearchable = r => preciseLookups.has(r.key) || Object.hasOwn(fxSearch, r.field);

function preciseRow(row, scope, field) {
  const candidate = { ...row, field: row.field || row.key, detail: row.detail || '' };
  if (row.nodeKey) candidate.node = nodes[row.nodeKey];
  if (field === 'work' || field === 'tmdb' || field === 'imdb') {
    const value = field === 'work' ? row.identity : nodes[row.identity][field];
    candidate.detail = [candidate.detail, preciseFields[field] + ' ' + value].filter(Boolean).join(' · ');
  }
  if (row.key === 'person' || Object.hasOwn(fxSearch, row.field)) {
    const refs = [...row.refs];
    const shared = scope ? refs.filter(id => scope.has(id)) : [];
    const count = row.scopeCount ?? shared.length;
    const examples = (shared.length ? shared : refs).slice(0,2).map(k => nodes[k]?.name).filter(Boolean);
    const label = count ? '关联 ' + count + ' 部' : '共 ' + (row.refCount ?? refs.length) + ' 部';
    const id = row.key === 'person' ? row.identity : row.staffId;
    candidate.detail = [row.staffId && row.kind, label, examples.join('、'), id && id !== row.text ? '编号 ' + id : '']
      .filter(Boolean).join(' · ');
  }
  return candidate;
}

// Only suggest a direct conversion for a unique match or an exact name/alias.
// The user explicitly chooses among namesakes, remakes and different fields.
function preciseConversions(t) {
  if (t?.key !== 'keyword') return [];
  const key = qnorm(t.text);
  if (!key) return [];
  const candidates = keywordIndex.match(key).filter(preciseSearchable);
  const matches = candidates.length === 1 ? candidates : candidates.filter(r => r.forms.includes(key));
  return matches.slice(0, 3).map(r => preciseRow(r));
}

function preciseLocal(field, key, scope, available) {
  const number = field === 'season' || field === 'episode';
  if (number) {
    const digits = /^\d+$/.test(key) ? String(Number(key)) : '';
    return (keywordIndex.groups.get(field) || [])
      .filter(r => available(r) && (digits ? String(r.identity).startsWith(digits) : r.forms.some(v => v.includes(key))))
      .sort((a,b) => a.identity - b.identity);
  }
  const id = ['work','tmdb','imdb'].includes(field);
  // makeKeywordIndex also indexes fxIndex's aliases (staff names, IDs, etc.).
  // Retain each fx_* key: chooseFor and fxFromTerms resolve the exact owner.
  const matches = keywordIndex.match(key).filter(row => {
    if (!available(row)) return false;
    if (id) {
      if (row.key !== 'show' && !(field !== 'work' && row.key === 'episodeTitle')) return false;
      const node = nodes[row.identity];
      return node && qnorm((field === 'work' ? node.key : node[field]) || '').includes(key);
    }
    return field ? (row.field || row.key) === field :
      preciseSearchable(row) || row.key === 'season' || row.key === 'episode';
  });
  const ranked = matches.map(row => ({
    row,
    exact: row.forms.includes(key),
    shared: scope.size ? [...row.refs].filter(id => scope.has(id)).length : 0,
    prefix: row.forms.some(v => v.startsWith(key)),
  }));
  return ranked.sort((a,b) =>
    b.exact - a.exact || b.shared - a.shared || b.prefix - a.prefix ||
    b.row.refs.size - a.row.refs.size || compareTerms(a.row.text,b.row.text)
  ).map(entry => entry.row);
}

// offset is an opaque continuation: server pages count raw results, including
// skipped existing selections. Local pages count filtered candidates instead.
async function preciseCandidates(field, word, terms = [], offset = 0, signal) {
  signal?.throwIfAborted();
  const query = word.trim(), key = qnorm(query);
  if (!key && field !== 'season' && field !== 'episode') return {items:[], hasMore:false, offset};
  const seen = new Set(terms.map(termId));
  const available = row => {
    if (seen.has(termId(row))) return false;
    // chooseFor expands an episode title into three terms.
    if (row.key !== 'episodeTitle') return true;
    const episode = row.node || nodes[row.nodeKey];
    return episode && !(seen.has('show|' + episode.show.key) &&
      seen.has('season|' + seasonText(episode.parent.num)) && seen.has('episode|第' + episode.num + '集'));
  };
  const {scope} = vfScope(terms);
  if (window.catalogApi && preciseLookups.has(field)) {
    const params = new URLSearchParams({q:query, field});
    if (scope.size) params.set('works', [...scope].slice(0,200).join(','));
    const items = [];
    let hasMore;
    do {
      params.set('limit', precisePageSize - items.length);
      params.set('offset', offset);
      const res = await fetch('./api/suggest?' + params, {signal});
      if (!res.ok) throw Error('暂时无法查询，请重新输入。');
      const data = await res.json();
      signal?.throwIfAborted();
      offset += data.items.length;
      hasMore = data.hasMore && data.items.length > 0;
      for (const row of data.items) {
        if (!available(row)) continue;
        items.push(preciseRow(row, scope));
      }
    } while (items.length < precisePageSize && hasMore);
    return {items, hasMore, offset};
  }
  const all = preciseLocal(field, key, scope, available);
  const items = all.slice(offset, offset + precisePageSize).map(row => preciseRow(row, scope, field));
  offset += items.length;
  return {items, hasMore: offset < all.length, offset};
}
