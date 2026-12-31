'use strict';
// Work on a private copy until the user applies the filter. A converted keyword
// is consumed, otherwise it would silently narrow a later union of two actors.
const preciseKeys = new Set(['keyword','person','show','role','episodeTitle','season','episode','file','guest','sameEpisode']);
const preciseFields = {
  '': '全部字段', person: '演员', show: '片名', role: '角色', episodeTitle: '集名',
  season: '季号', episode: '集号', file: '原件编号', work: '作品号', tmdb: 'TMDB 编号', imdb: 'IMDb 编号',
};
const preciseLookups = new Set(['person','show','role','episodeTitle','file']);
function preciseHTML() {
  return '<section id="precise" class="vfSection"><h3>作品与人物</h3>' +
    '<div id="preciseKeywords"></div><div id="preciseChips"></div>' +
    '<div id="preciseLookup"><select id="preciseField" aria-label="筛选字段">' +
    Object.entries(preciseFields).map(([k, v]) => '<option value="' + k + '">' + v + '</option>').join('') +
    '</select><div class="preciseBox">' + ic('Search', 16) +
    '<input type="search" role="combobox" maxlength="128" aria-label="查找筛选条件" id="preciseInput" autocomplete="off" ' +
    'aria-autocomplete="list" aria-expanded="false" aria-controls="preciseList"></div>' +
    '<div id="preciseOptions" hidden></div></div><div id="preciseActors"></div></section>';
}
function preciseRead() {
  const input = $('#preciseInput');
  if (input.value.trim()) {
    input.focus();
    throw Error('请选中一个候选项，或清空查找框。');
  }
  return $('#precise').terms;
}
function preciseInit(draft) {
  const root = $('#precise'), field = $('#preciseField'), input = $('#preciseInput');
  const chips = $('#preciseChips'), options = $('#preciseOptions'), lookup = $('#preciseLookup');
  const relevant = t => preciseKeys.has(t.key);
  const other = draft.filter(t => !relevant(t));
  const selected = key => root.terms.some(t => t.key === key);
  let conversions, active, rows, offset, more, scope;
  const batch = 10;
  function update(terms) {
    const actors = terms.filter(t => t.key === 'person' && !t.unmatched);
    const same = actors.length > 1 && !actors.some(t => t.relation === 'any');
    root.terms = normalizedTerms(terms.filter(t =>
      (t.key !== 'guest' || actors.length) && (t.key !== 'sameEpisode' || same)));
    scope = null;
    conversions = [];
    const remove = (t, i) =>
      '<button type="button" data-precise-remove="' + i + '" data-field="' + t.key +
      '" aria-label="移除' + esc(describe(t)) + '"><span>' + esc(termKinds[t.key]) + '</span>' +
      '<b>' + esc(t.text) + '</b>' + ic('X', 13) + '</button>';
    const words = relationGroups(root.terms).get('keyword');
    const mode = words?.indices.length > 1
      ? '<div>关键词关系 ' + relationSelect('keyword', words.mode, '关键词') + '</div>' : '';
    $('#preciseKeywords').innerHTML = mode + root.terms.map((t, i) => {
      if (t.key !== 'keyword') return '';
      const key = qnorm(t.text);
      const candidates = keywordIndex.match(key).filter(r => preciseLookups.has(r.key));
      const matches = candidates.length === 1 ? candidates : candidates.filter(r => r.forms.includes(key));
      const actions = matches.slice(0, 3).map(r => {
        const index = conversions.push({ row:r, replace:t }) - 1;
        const name = r.key === 'show' ? showTerm(nodes[r.identity]).text : r.text;
        return '<button type="button" class="preciseConvert" data-precise-convert="' + index +
          '" data-field="' + r.key + '">' + ic('ChevronRight', 13) + '<span>转为' +
          esc(preciseFields[r.key]) + '「' + esc(name) + '」</span></button>';
      });
      return '<div>' + remove(t, i) + actions.join('') + '</div>';
    }).join('');
    const tags = root.terms.filter(t => !['keyword', 'guest', 'sameEpisode'].includes(t.key));
    chips.innerHTML = groupedChips(tags, t => remove(t, root.terms.indexOf(t)));
    const check = (id, text) => '<label class="vfToggle"><input type="checkbox" id="' + id + '"' +
      (selected(id) ? ' checked' : '') + '>' + text + '</label>';
    $('#preciseActors').innerHTML = (actors.length ? check('guest', '仅看客串') : '') +
      (same ? check('sameEpisode', '仅看同集') : '');
    $('#vfError').textContent = '';
  }
  function hide() {
    root.pending?.abort();
    root.pending = null;
    options.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }
  function reset() {
    input.value = '';
    rows = [];
    $('#vfError').textContent = '';
    hide();
  }
  function choose(row, replace) {
    if (!row) return;
    const terms = root.terms.filter(t => t !== replace);
    update(chooseFor(terms, row));
    reset();
    if (replace) field.value = row.key;
    placeholder();
    input.focus({ preventScroll:true });
  }
  function setActive(index, scroll = false) {
    if (index < 0 || index >= rows.length) return;
    active = index;
    for (const el of options.querySelectorAll('[data-index]'))
      el.setAttribute('aria-selected', Number(el.dataset.index) === active ? 'true' : 'false');
    input.setAttribute('aria-activedescendant', 'preciseRow' + active);
    if (scroll) $('#preciseRow' + active).scrollIntoView({block:'nearest'});
  }
  function replacement(row) {
    const key = qnorm(input.value);
    return root.terms.find(t => t.key === 'keyword' &&
      (qnorm(t.text) === key || qnorm(t.text) === qnorm(row.text)));
  }
  function render(from) {
    const items = rows.map((r,i) => {
      const related = [...(r.refs || [])].filter(k => scope.has(k));
      const replace = replacement(r);
      const detail = r.key === 'person' ? (related.length ? '关联 ' + related.length + ' 部 · ' : '') +
        (related.length ? related : [...r.refs]).slice(0,2).map(k => nodes[k]?.name).join('、') : r.detail;
      const tip = [detail, replace && '替换关键词「' + replace.text + '」'].filter(Boolean).join(' · ');
      return '<button type="button" title="' + esc(tip) + '" role="option" tabindex="-1" data-index="' + i + '" id="preciseRow' + i +
        '" data-field="' + r.key + '" data-id="' + esc(r.identity) + '"><small>' + esc(preciseFields[r.key]) +
        '</small><b>' + esc(r.text) + '</b><span>' + esc(tip) + '</span>' + ic('Plus', 14) + '</button>';
    }).join('');
    options.innerHTML = '<div role="listbox" id="preciseList">' + items + '</div>' +
      (more ? '<button type="button" id="preciseMore">加载更多</button>' : '') +
      (!items && !more ? '<p>未找到可添加的条件，请更换关键词。</p>' : '');
    setActive(from, from > 0);
    if (!from) options.scrollTop = 0;
  }
  function localRows(key, kind) {
    const id = ['work','tmdb','imdb'].includes(kind);
    const candidates = keywordIndex.match(key);
    if (['season','episode'].includes(kind) && !key)
      return [...keywordIndex.groups.get(kind) || []].sort((a,b) => a.identity - b.identity);
    const available = candidates.filter(r => {
      if (id) {
        const n = nodes[r.identity];
        return ['show','episodeTitle'].includes(r.key) && n &&
          (kind !== 'work' || r.key === 'show') && qnorm((kind === 'work' ? n.key : n[kind]) || '').includes(key);
      }
      return kind ? r.key === kind : preciseLookups.has(r.key) || ['season','episode'].includes(r.key);
    });
    const score = r => Number(r.forms.includes(key))*4 + Number([...r.refs].some(k => scope.has(k)))*2 +
      Number(r.forms.some(v => v.startsWith(key)));
    return available.map(r => [r, score(r)]).sort((a,b) => b[1] - a[1]).map(pair => pair[0]);
  }
  async function find(next = false) {
    const word = input.value.trim(), key = qnorm(word), kind = field.value;
    if (!next) {
      root.pending?.abort();
      root.pending = null;
      rows = []; offset = 0; more = false;
    }
    if (!key && !['season','episode'].includes(kind)) return hide();
    if (root.pending) return;
    options.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    scope ??= vfScope([...other, ...root.terms]).scope;
    const seen = new Set(root.terms.map(termId)), from = rows.length;
    const valid = r => !seen.has(termId(r));
    if (window.catalogApi && preciseLookups.has(kind)) {
      const req = root.pending = new AbortController();
      if (!next) options.innerHTML = '<p>正在查找…</p>';
      try {
        do {
          const params = new URLSearchParams({q:word, field:kind, limit:batch, offset});
          if (scope.size) params.set('works', [...scope].slice(0,200).join(','));
          const res = await fetch('./api/suggest?' + params, {signal:req.signal});
          if (!res.ok) throw Error();
          const data = await res.json();
          if (req.signal.aborted || !root.isConnected) return;
          offset += data.items.length;
          more = data.hasMore && data.items.length > 0;
          rows.push(...data.items.filter(valid).map(t => ({...t, node:nodes[t.nodeKey]})));
        } while (rows.length === from && more);
      } catch {
        if (!req.signal.aborted) options.innerHTML = '<p>暂时无法查询，请重新输入。</p>';
        return;
      } finally {
        if (!req.signal.aborted) root.pending = null;
      }
    } else {
      const all = localRows(key, kind).filter(valid);
      rows = all.slice(0, from + batch);
      more = rows.length < all.length;
    }
    render(from);
  }
  function placeholder() {
    input.placeholder = field.value ? '查找' + preciseFields[field.value] : '输入演员、片名、角色、集名或编号';
  }
  field.value = '';
  reset();
  update(draft.filter(relevant));
  placeholder();
  field.onchange = () => {
    placeholder();
    input.focus();
  };
  input.onfocus = () => find();
  input.oninput = e => { if (!e.isComposing) find(); };
  input.oncompositionend = () => find();
  input.onkeydown = e => {
    if (e.isComposing) return;
    if (e.key === 'Escape' && (input.value || !options.hidden)) {
      e.preventDefault();
      reset();
    }
    if (options.hidden) return;
    if (['ArrowDown','ArrowUp','Enter'].includes(e.key)) {
      e.preventDefault();
      if (e.key === 'Enter') {
        if (rows[active]) choose(rows[active], replacement(rows[active]));
      } else setActive(Math.min(rows.length - 1, Math.max(0, active + (e.key === 'ArrowDown' ? 1 : -1))), true);
    }
  };
  lookup.onfocusout = e => { if (!lookup.contains(e.relatedTarget)) hide(); };
  options.onmousedown = e => e.preventDefault();
  root.onclick = e => {
    const el = e.target.closest('button');
    if (!el) return;
    const {index,preciseRemove,preciseConvert} = el.dataset;
    if (index != null) choose(rows[index], replacement(rows[index]));
    if (preciseRemove != null) update(root.terms.filter((_, i) => i !== +preciseRemove));
    if (preciseConvert != null) {
      const {row,replace} = conversions[preciseConvert];
      choose(row, replace);
    }
    if (el.id === 'preciseMore') find(true);
  };
  root.onchange = e => {
    const {id,checked,value,dataset} = e.target;
    if (dataset.relation) update(root.terms.map(t => t.key === dataset.relation ? {...t, relation:value} : t));
    if (['guest','sameEpisode'].includes(id))
      update(checked ? [...root.terms, {key:id,text:id === 'guest' ? '客串' : '同集'}] : root.terms.filter(t => t.key !== id));
  };
}
