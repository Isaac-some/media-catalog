'use strict';
const bar = $('#searchForm'),
  pop = $('#suggest'),
  basket = $('#queryTerms');
let draft = [],
  typing = false,
  marked = false,
  choices = [],
  hi = -1,
  take = 10,
  dirty = false,
  choosing = false;
const showPopup = (on) => {
  pop.hidden = !on;
  input.setAttribute('aria-expanded', String(on));
  if (!on) input.removeAttribute('aria-activedescendant');
};
function baseTerms() {
  return termsFor(st).filter((t) => t.key !== 'invalid');
}
function chipRow() {
  basket.innerHTML = draft
    .map((t, i) =>
      btn(
        'draftRemove:' + i,
        '<span>' + esc(t.text) + '</span>' + ic('X', 13),
        'term',
        '移除' + (termKinds[t.key] || '条件') + '「' + t.text + '」',
        'data-field="' + t.key + '"',
      ),
    )
    .join('');
  basket.scrollTop = 0;
  input.placeholder = draft.length ? '继续添加条件' : '输入演员、片名、素材类型…';
  requestState();
}
function requestState() {
  dirty = !!input.value.trim() || termText(draft) !== termText(baseTerms());
  bar.classList.toggle('filled', !!(draft.length || input.value));
  bar.classList.toggle('dirty', dirty);
  bar.classList.toggle('markAll', marked);
  $('#commit').title = dirty ? '搜索当前条件（回车）' : '搜索（回车）';
}
function syncBar() {
  marked = false;
  draft = baseTerms();
  input.value = st.parseError ? queryText() : '';
  chipRow();
  showPopup(false);
}
function rankWords(key, existing, scope, restricted) {
  const seen = new Set(existing.map(termId));
  const priority = [
    'quality',
    'edition',
    'show',
    'person',
    'role',
    'episodeTitle',
    'type',
    'genre',
    'year',
    'episode',
    'season',
    'fmt',
    'width',
    'height',
    'file',
  ];
  const out = keywordIndex
    .match(key)
    .filter(
      (t) =>
        !seen.has(termId(t)) &&
        (t.key !== 'guest' || existing.some((x) => x.key === 'person')) &&
        (t.key !== 'sameEpisode' || existing.filter((x) => x.key === 'person').length > 1),
    );
  return out
    .map((t) => ({
      t,
      priority: priority.indexOf(t.key) < 0 ? priority.length : priority.indexOf(t.key),
      n: restricted ? [...(t.refs || [])].filter((id) => scope.has(id)).length : t.refs?.size || 0,
      exact: t.forms.includes(key),
      prefix: t.forms.some((f) => f.startsWith(key)),
    }))
    .sort(
      (a, b) =>
        b.exact - a.exact ||
        Number(!!b.n) - Number(!!a.n) ||
        a.priority - b.priority ||
        b.n - a.n ||
        b.prefix - a.prefix ||
        compareTerms(a.t.text, b.t.text),
    );
}
function chooseFor(base, t) {
  let extra = [t];
  if (t.key === 'show' && nodes[t.identity]) {
    extra = [showTerm(nodes[t.identity])];
  } else if (t.key === 'episodeTitle') {
    const e = t.node;
    base = base.filter((v) => !['show', 'episode', 'season'].includes(v.key));
    extra = [
      showTerm(e.show),
      { key: 'season', text: seasonText(e.parent.num) },
      { key: 'episode', text: '第' + e.num + '集' },
    ];
  } else if (t.key === 'role' && t.show) {
    base = base.filter((v) => !['show', 'role'].includes(v.key));
    extra = [
      nodes[t.showKey] ? showTerm(nodes[t.showKey]) : { key: 'show', text: t.show },
      { key: 'role', text: t.text },
    ];
  }
  return mergeTerms(base, extra);
}
function typedTerms(word) {
  const p = actorQuery(word);
  if (!p || p.error) return null;
  const a = termsFor(asView(p, word));
  return a.length ? a : null;
}
function setCursor(idx) {
  hi = idx;
  const rows = pop.querySelectorAll('[data-act^="draftAdd:"]');
  for (let i = 0; i < rows.length; i++) {
    rows[i].classList.toggle('active', i === idx);
    rows[i].setAttribute('aria-selected', i === idx ? 'true' : 'false');
  }
  const item = rows[idx];
  if (item) {
    if (idx > 0) item.scrollIntoView({ block: 'nearest' });
    else pop.scrollTop = 0;
    input.setAttribute('aria-activedescendant', item.id);
  } else input.removeAttribute('aria-activedescendant');
}
function suggest(more = false) {
  if (typing || choosing || modal.open) return;
  if (more !== true) take = 10;
  else take += 10;
  choices = [];
  hi = -1;
  input.removeAttribute('aria-activedescendant');
  const word = input.value.trim(),
    key = qnorm(word),
    seen = new Set(draft.map(termId));
  const { scope, restricted } = vfScope(draft),
    person = draft.some((t) => t.key === 'person');
  const item = (t, text, cl, meta = '') => {
    const i = choices.push(t) - 1;
    return btn(
      'draftAdd:' + i,
      text,
      cl,
      t.text,
      'id="choice-' +
        i +
        '" role="option" aria-selected="false" data-field="' +
        t.key +
        '" data-id="' +
        esc(t.identity ?? t.text) +
        '" ' +
        meta,
    );
  };
  let body = '',
    footer = '',
    hint = '';
  if (!word) {
    const items = (k) => (keywordIndex.groups.get(k) || []).filter((t) => !seen.has(termId(t)));
    const best = (k) =>
      items(k)
        .map((t) => [t, [...t.refs].filter((id) => scope.has(id)).length])
        .filter((a) => a[1])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map((a) => a[0]);
    const row = (key, list) =>
      list.length
        ? '<div class="termRow"><b>' +
          key +
          '</b><div>' +
          list.map((t) => item(t, esc(t.text), 'termChoice')).join('') +
          '</div></div>'
        : '';
    body =
      '<div class="vfLookup"><b>输入查找</b>' +
      [
        ['person', '演员'],
        ['show', '片名'],
        ['role', '角色'],
        ['episodeTitle', '集名'],
        ['director', '导演'],
        ['company', '制作公司'],
        ['file', '编号'],
      ]
        .map(([k, v]) => btn('draftLookup:' + k, ic('Search', 13) + v, 'termChoice'))
        .join('') +
      '</div>' +
      row('作品类型', fxIndex().filter((it) => it.field === 'medium' && !seen.has(termId(it)))) +
      row('素材类型', items('type')) +
      row('正片规格', [...items('quality'), ...items('edition')]) +
      row('文件格式', items('fmt')) +
      row('题材', items('genre')) +
      (person
        ? row('名单', [
            ...items('guest'),
            ...(draft.filter((t) => t.key === 'person').length > 1 ? items('sameEpisode') : []),
          ])
        : '');
    hint = '可连续选择，选好后点「搜索」或按回车';
  } else {
    let arr = key ? rankWords(key, draft, scope, restricted) : [];
    const p = actorQuery(word),
      valid = p && !p.error;
    const ts = valid ? termsFor(asView(p, word)) : [];
    const typed = ts.length && !ts.every((t) => seen.has(termId(t)));
    if (
      typed &&
      (!arr[0]?.exact || ts.length > 1) &&
      !arr.some((o) => o.exact && ['episodeTitle', 'show'].includes(o.t.key))
    ) {
      const combination = { key: 'query', text: word, terms: ts };
      arr.unshift({ t: combination, n: 0, exact: true });
    }
    for (const { t, n } of arr.slice(0, take)) {
      const prior = singleTerm.has(t.key) && draft.find((v) => v.key === t.key);
      let detail = t.detail || '';
      if (t.key === 'person')
        detail =
          (restricted && n ? (person ? '同剧 ' : '关联 ') + n + ' 部 · ' : '') +
          [...t.refs]
            .sort((a, b) => Number(scope.has(b)) - Number(scope.has(a)))
            .slice(0, 2)
            .map((id) => nodes[id].name)
            .join('、');
      if (prior) detail = '替换「' + prior.text + '」';
      if (t.key === 'query') detail = ts.map((v) => v.text).join(' · ');
      const label = t.key === 'query' ? (ts.length > 1 ? '组合' : termKinds[ts[0].key]) : termKinds[t.key];
      body += item(
        t,
        '<em>' +
          esc(label) +
          '</em><span>' +
          esc(t.text) +
          '</span><small>' +
          esc(detail) +
          '</small>' +
          ic('Plus', 15),
        'option',
      );
    }
    if (!body)
      body =
        '<p class="noWord">' +
        (seen.size && draft.some((t) => qnorm(t.text) === key)
          ? '已添加此条件，可继续输入。'
          : word.includes('导演')
            ? '请在「筛选」的更多作品条件中查找已采集的导演。'
            : '未找到匹配词条，已选条件会保留。') +
        '</p>';
    if (arr.length > take) body += btn('draftMore', '加载更多' + ic('ChevronDown', 14), 'moreWords');
    hint = '点击词条或按 Tab 添加，回车搜索';
  }
  footer =
    btn('draftClear', '清空重选', 'textBtn') +
    (!word ? btn('draftAdvanced', '更多条件' + ic('ChevronRight', 13), 'textBtn') : '');
  const old = more === true ? pop.scrollTop : 0;
  const summary =
    draft.length > 3
      ? '<div class="allConditions">' +
        draft.map((t, i) => btn('draftRemove:' + i, esc(t.text) + ic('X', 12), 'tinyTerm')).join('') +
        '</div>'
      : '';
  pop.innerHTML =
    '<div class="barHint"><span>' +
    hint +
    '</span>' +
    footer +
    '</div>' +
    summary +
    '<div role="listbox" id="inlineOptions" aria-label="候选条件">' +
    body +
    '</div>';
  showPopup(true);
  pop.scrollTop = old;
  if (word && choices.length) setCursor(more === true ? take - 10 : 0);
  requestState();
}
function stayInBar() {
  marked = false;
  choosing = true;
  chipRow();
  input.focus({ preventScroll: true });
  choosing = false;
  suggest();
}
function addedTerms(t) {
  return t.terms ? mergeTerms(draft, t.terms) : chooseFor(draft, t);
}
function addChoice(i) {
  const t = choices[i];
  if (!t) return;
  draft = addedTerms(t);
  input.value = '';
  stayInBar();
}
function eraseChip(i) {
  const wasApplied = pop.hidden && !dirty;
  if (draft[i]?.key === 'person' && draft.find((t) => t.key === 'person') === draft[i])
    draft = draft.filter((t) => t.key !== 'guest');
  draft.splice(i, 1);
  if (wasApplied) return searchTerms(draft);
  stayInBar();
}
function submitBar() {
  if (typing) return;
  const q = input.value.trim();
  if (!q) return searchTerms(draft);
  const choice = !pop.hidden && hi >= 0 ? choices[hi] : null;
  if (
    choice &&
    (hi > 0 ||
      choice.key === 'episodeTitle' ||
      choice.key === 'role' ||
      (!typedTerms(q) && choice.key !== 'query'))
  )
    return searchTerms(addedTerms(choice));
  if (
    choice &&
    (choice.key.startsWith('fx_') || (vfKeys.includes(choice.key) && choice.forms?.includes(qnorm(q))))
  )
    return searchTerms(addedTerms(choice));
  if (!draft.length) return search(q);
  const pieces = typedTerms(q);
  if (pieces)
    return searchTerms(pieces.length === 1 ? chooseFor(draft, pieces[0]) : mergeTerms(draft, pieces));
  if (choice) return searchTerms(addedTerms(choice));
  if (!pop.hidden && draft.some((t) => qnorm(t.text) === qnorm(q))) return searchTerms(draft);
  suggest();
  pop.querySelector('.noWord')?.classList.add('attention');
}
function initBar() {
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', 'inlineOptions');
  input.onfocus = () => suggest();
  input.onclick = () => {
    marked = false;
    requestState();
    if (pop.hidden) suggest();
  };
  input.addEventListener('compositionstart', () => {
    typing = true;
    if (marked) {
      draft = [];
      marked = false;
      chipRow();
    }
  });
  input.addEventListener('compositionend', () => {
    typing = false;
    suggest();
  });
  input.oninput = () => {
    if (marked) {
      draft = [];
      marked = false;
      chipRow();
    }
    if (!typing) suggest();
  };
  input.onkeydown = (e) => {
    if (typing || e.isComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      syncBar();
      input.blur();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
      marked = true;
      requestState();
      return;
    }
    if (marked && ['Backspace', 'Delete'].includes(e.key)) {
      e.preventDefault();
      draft = [];
      input.value = '';
      return stayInBar();
    }
    if (e.key === 'Backspace' && !input.value && draft.length) {
      e.preventDefault();
      return eraseChip(draft.length - 1);
    }
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      if (pop.hidden) suggest();
      if (!choices.length) return;
      if (e.key === 'ArrowDown' && hi === choices.length - 1 && pop.querySelector('.moreWords'))
        return suggest(true);
      setCursor(
        hi < 0
          ? e.key === 'ArrowDown'
            ? 0
            : choices.length - 1
          : (hi + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length,
      );
      return;
    }
    if (
      !pop.hidden &&
      hi >= 0 &&
      ((e.key === 'Tab' && !e.shiftKey) ||
        e.key === ',' ||
        e.key === '，' ||
        (e.key === ' ' && input.value.trim() && choices[hi]?.text === input.value.trim()))
    ) {
      e.preventDefault();
      return addChoice(hi);
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      submitBar();
    }
  };
  bar.onsubmit = (e) => {
    e.preventDefault();
    submitBar();
  };
  bar.addEventListener('mousedown', (e) => {
    if (e.target.closest('button[type="button"]')) e.preventDefault();
  });
  bar.addEventListener('click', (e) => {
    if (e.target === bar || e.target === basket || e.target.closest('#mag')) return stayInBar();
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const [act, id] = b.dataset.act.split(':');
    if (!act.startsWith('draft')) return;
    e.stopPropagation();
    switch (act) {
      case 'draftAdd':
        return addChoice(+id);
      case 'draftMore':
        return suggest(true);
      case 'draftRemove':
        return eraseChip(+id);
      case 'draftClear':
        draft = [];
        input.value = '';
        if (st.searched || baseTerms().length) return search('', 'blank');
        return stayInBar();
      case 'draftAdvanced':
        showPopup(false);
        return filters();
      case 'draftLookup':
        showPopup(false);
        return addTerm(draft.slice(), id);
      case 'draftOpen':
        if (input.value && hi >= 0 && choices[hi]) return addChoice(hi);
        return stayInBar();
    }
  });
  bar.addEventListener('focusout', () =>
    setTimeout(() => {
      if (!bar.contains(document.activeElement)) showPopup(false);
    }, 0),
  );
}

// 仅在结构化条件无法解析时，尝试原件编号和片名片段。
let fallbackTitles;
function fallbackAction(q) {
  const t = norm(q);
  if (!t) return ['none'];
  if (kinds.slice(1).includes(t)) return ['type', t];
  for (const id of filenameMap.values()) if (norm(id) === t) return ['file', id];
  const digits = '零一二三四五六七八九十';
  const sig = t.replace(/[一二三四五六七八九十]+(?=[季集])/g, (c) =>
    c.includes('十')
      ? (c.startsWith('十') ? 1 : digits.indexOf(c[0])) * 10 +
        (c.endsWith('十') ? 0 : digits.indexOf(c.at(-1)))
      : digits.indexOf(c),
  );
  fallbackTitles ??= DATA.nodes.map((n) => ({ n, names: titles(n).map(norm) }))
    .sort((a, b) => a.n.lv - b.n.lv);
  const partial = !/^\d+$/.test(sig);
  const hit = fallbackTitles.find(({ names }) => names.includes(t)) ||
    fallbackTitles.find(({ names }) => names.some((x) => x === sig || (partial && x.includes(sig))));
  return hit ? ['node', hit.n.key] : ['none'];
}
function search(q, action, sort = '默认顺序') {
  if (!localCatalog && typeof action === 'string' && action.startsWith('z:'))
    return search(action === 'z:pair' ? '张颂文、高叶' : action === 'z:guest' ? '张颂文 客串' : '张颂文');
  const r = action || actorQuery(q);
  const [a, p] = typeof r === 'string' ? r.split(':') : r && !r.error ? ['parsed'] : fallbackAction(q);
  save();
  Object.assign(st, a === 'parsed' ? asView(r, q) : clean(), { mode: 'A' });
  if (a !== 'parsed') st.node = null;
  input.blur();
  showPopup(false);
  if (a === 'parsed') {
    if (st.node) family(st.node).forEach((n) => st.expanded.add(n.key));
    if (
      r.fileId ||
      (!r.node && !r.ids && !groups.includes(r.type) && (r.type !== '全部' || r.width || r.height || r.fmt))
    )
      st.mode = 'B';
  } else if (a === 'node') {
    st.raw = q;
    st.node = nodes[p];
    family(st.node).forEach((n) => st.expanded.add(n.key));
  } else if (a === 'file') {
    st.fileId = p;
    st.raw = q;
    st.mode = 'B';
  } else if (a === 'type') {
    st.type = p;
    st.raw = q;
    st.mode = 'B';
  } else if (a === 'wide') {
    st.type = '剧照';
    st.width = 1920;
  } else if (a === 'trailer') {
    st.type = '预告片';
  } else if (!localCatalog && a === 'example') {
    st.raw = '狂飙 第一季 第1集';
    st.node = nodes.tv_210757_1_1;
    family(st.node).forEach((n) => st.expanded.add(n.key));
  } else if (q) {
    st.q = q;
    st.query = 'none';
    st.parseError = r?.error || '未找到匹配的片名、演员或编号。';
  }
  st.searched = Boolean(q.trim() || ['wide', 'trailer', 'example', 'node', 'file', 'type'].includes(a));
  st.sort = sort;
  if (screening()) st.mode = 'B';
  if (verActive(st)) st.mode = 'A';
  if (kindFor(st) === '集') st.limit = 60;
  document.body.classList.remove('menu');
  render();
}
