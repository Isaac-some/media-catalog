'use strict';
const bar = $('#searchForm'), pop = $('#suggest');
let draft = [];
const showPopup = (on) => {
  pop.hidden = !on;
  input.setAttribute('aria-expanded', String(on));
  if (!on) input.removeAttribute('aria-activedescendant');
};
function baseTerms() {
  return termsFor(st).filter(t => t.key !== 'invalid');
}
function termDisplay(t) {
  let kind = filterFields.get(t.key)?.label || termKinds[t.key] || '关键词';
  let value = t.text;
  // 面板带回的区间和属性已经含有名称，展示时只保留一次。
  if (t.key.startsWith('fx_') && value.includes(' · ')) {
    const split = value.indexOf(' · ');
    kind = value.slice(0, split);
    value = value.slice(split + 3);
  } else if ((t.key === 'width' || t.key === 'height') && value.startsWith(kind)) {
    value = value.slice(kind.length);
  }
  return {kind,value};
}
function expressionChips({tree,rows,extras}, chip) {
  // Use the original row for removal even when the expression changes its order.
  const symbol = s => '<span class="' + (s==='(' || s===')' ? 'termBracket' : 'termBetween') + '">' + s + '</span>';
  const expression = formatLogic(tree, n=>chip(rows[n-1]),symbol);
  return expression + extras.map(chip).join('') + btn('editLogic','编辑关系','textBtn');
}
function syncBar() {
  draft = baseTerms();
  const words = draft.filter(t => t.key === 'keyword');
  input.value = st.parseError ? queryText() : words.map(t => t.text).join('、');
  bar.classList.toggle('filled', !!input.value);
  showPopup(false);
  // A lone keyword already appears in the input. Mixed queries need the full expression.
  if (!draft.length || (draft.length === 1 && words.length === 1)) return;
  const visible = [...words, ...draft.filter(t => t.key !== 'keyword')];
  const chip = t => {
    const {kind, value} = termDisplay(t);
    return btn(
      'draftRemove:' + draft.indexOf(t),
      '<small>' + esc(kind) + '：</small><span>' + esc(value) + '</span>' + ic('X', 13),
      'term',
      '移除' + kind + '「' + value + '」',
      'data-field="' + esc(t.key) + '"',
    );
  };
  const chips = st.logicDraft?.custom ? expressionChips(st.logicDraft,chip) : groupedChips(visible,chip);
  $('#appliedTerms').innerHTML = '<b>已用条件</b>' + chips + btn('draftReset', '清空重选', 'textBtn');
}
// 顶栏只产生文本。保留英文片名里的空格，字段限定仅从筛选或 CSV 进入。
function barTerms() {
  const words = input.value.split(/[、，]/).map(w => w.trim()).filter(Boolean);
  const previous = draft.filter(t => t.key === 'keyword');
  if (words.join('、') === previous.map(t => t.text).join('、')) return draft;
  const terms = words.map(text => ({key:'keyword', text, explicitKeyword:true, relation:previous[0]?.relation}));
  return mergeTerms(draft.filter(t => t.key !== 'keyword'), terms);
}
function applyBar(terms) {
  if (!terms.length) return search('', 'blank');
  if (!st.logicDraft?.custom) return searchTerms(terms, st.sort);
  const plan = editQueryPlan(terms);
  if (!plan || plan.error) return selToast(plan?.error || '请核对条件关系');
  search(termText(terms),plan,st.sort);
}
function withoutTerm(terms,i) {
  const actors = relationGroups(terms).get('person');
  const removeLead = i === actors?.indices[0] && actors.mode === 'all';
  let next = normalizedTerms(terms.filter((_,index)=>index!==i));
  if (removeLead || !relationGroups(next).has('person')) next = next.filter(t=>t.key!=='guest');
  if (next.some(t=>t.key==='sameEpisode') && !(vfPlan(next)?.actorNames?.length > 1))
    next = next.filter(t=>t.key!=='sameEpisode');
  if (!next.some(t=>t.key==='quality' || t.key==='edition' || (t.key==='type' && t.text==='正片')))
    next = next.filter(t=>t.key!=='complete');
  return next;
}
function eraseChip(i) {
  draft = withoutTerm(draft,i);
  applyBar(draft);
}
function initBar() {
  main.addEventListener('change', e => {
    if (!e.target.closest('#appliedTerms')) return;
    const field = e.target.dataset.relation;
    const groups = relationGroups(draft), group = groups.get(field);
    if (!group?.configurable) return;
    group.mode = e.target.value;
    let next = normalizedTerms(draft, groups);
    if (field === 'person' && group.mode === 'any') next = next.filter(t => t.key !== 'sameEpisode');
    applyBar(next);
  });
  main.addEventListener('click', e => {
    const el = e.target.closest('#appliedTerms [data-act]');
    if (!el) return;
    e.stopPropagation();
    if (el.dataset.act === 'editLogic') { vfPicker(); $('#logicEntry select')?.focus(); return; }
    if (el.dataset.act === 'draftReset') return search('', 'blank');
    eraseChip(Number(el.dataset.act.split(':')[1]));
  });
  let cursor = -1, suggestions = [], composing = false;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', 'inlineOptions');
  function suggest() {
    bar.classList.toggle('filled', !!input.value);
    const word = input.value.split(/[、，]/).pop().trim();
    cursor = -1;
    input.removeAttribute('aria-activedescendant');
    if (composing || !word) return showPopup(false);
    const key = qnorm(word);
    const rows = textRows(word);
    const kinds = new Map();
    for (const row of rows) {
      if (!kinds.has(row.text)) kinds.set(row.text, new Set());
      kinds.get(row.text).add(row.kind || termKinds[row.key] || '关键词');
    }
    suggestions = [...kinds.keys()].sort((a,b) =>
      Number(qnorm(b) === key) - Number(qnorm(a) === key) ||
      Number(qnorm(b).startsWith(key)) - Number(qnorm(a).startsWith(key)) ||
      a.length - b.length || compareTerms(a,b)).slice(0,8);
    pop.innerHTML = '<p>补全关键词 · 指定演员、片名等字段请用「筛选」</p><div id="inlineOptions" role="listbox">' +
      suggestions.map((txt,i) => '<button class="option" type="button" tabindex="-1" role="option" id="word' + i +
        '" data-index="' + i + '">' + ic('Search',14) + '<span>' + esc(txt) + '</span><em>' + esc([...kinds.get(txt)].join('、')) + '</em></button>').join('') + '</div>';
    showPopup(!!suggestions.length);
  }
  function complete(i) {
    const text = input.value;
    input.value = text.slice(0, Math.max(text.lastIndexOf('、'),text.lastIndexOf('，'))+1) + suggestions[i];
    input.focus();
    showPopup(false);
  }
  input.oncompositionstart = () => { composing = true; };
  input.oncompositionend = () => { composing = false; suggest(); };
  input.oninput = suggest;
  input.onkeydown = e => {
    if (e.isComposing || composing || pop.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); return showPopup(false); }
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      cursor = cursor < 0 && step < 0 ? suggestions.length-1 : (cursor+step+suggestions.length)%suggestions.length;
      pop.querySelectorAll('.option').forEach((el,i) => {
        el.classList.toggle('active', i === cursor);
        el.setAttribute('aria-selected', String(i === cursor));
      });
      input.setAttribute('aria-activedescendant','word'+cursor);
      $('#word'+cursor).scrollIntoView({block:'nearest'});
    } else if (e.key === 'Tab' && cursor >= 0) {
      e.preventDefault();
      complete(cursor);
    }
  };
  pop.onclick = e => {
    const target = e.target.closest('[data-index]');
    if (target) complete(Number(target.dataset.index));
  };
  bar.onsubmit = e => {
    e.preventDefault();
    if (composing) return;
    if (!pop.hidden && cursor >= 0) complete(cursor);
    applyBar(barTerms());
  };
  $('#clearQ').onclick = () => {
    input.value = '';
    applyBar(barTerms());
    input.focus();
  };
  $('#csvSearch').onclick = () => { showPopup(false); openCsvSearch(); };
  bar.addEventListener('focusout', () => setTimeout(() => {
    if (!bar.contains(document.activeElement)) showPopup(false);
  }, 0));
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
    extra = [
      nodes[t.showKey] ? showTerm(nodes[t.showKey]) : { key: 'show', text: t.show },
      { key: 'role', text: t.text },
    ];
  }
  return mergeTerms(base, extra);
}
const namedFields = {
  ...Object.fromEntries(Object.entries(relationLabels).map(([key, label]) => [label, key])),
  演员: 'person', 片名: 'show', 剧名: 'show', 角色: 'role', 集名: 'episodeTitle',
  资源类型: 'type', 素材类型: 'type', 关键词: 'keyword', 清晰度: 'quality', 格式: 'fmt', 特殊格式: 'edition',
};
const matchesField = (t, key) => (t.field || t.key) === key;
const fieldPattern = new RegExp('^(' + Object.keys(namedFields).join('|') + ')\\s*[:：]\\s*');
const fieldBreak = new RegExp('[\\s+＋，,、]+(?=(?:' + Object.keys(namedFields).join('|') + ')\\s*[:：])');
function fieldTerms(word, prefix) {
  const key = namedFields[prefix[1]], text = word.slice(prefix[0].length).trim();
  const token = qnorm(text);
  if (key === 'type' && groups.includes(text)) return [{ key, text }];
  const matches = keywordIndex.match(token);
  const exact = matches.filter(t => matchesField(t, key) && t.forms.includes(token));
  // 未找到指定字段时保留原条件，不能退回到其他类型的同名候选。
  if (!exact.length) {
    if (key === 'keyword' && textRows(text, matches).length) return [{ key, text, explicitKeyword: true }];
    // 先尝试完整值，含空格的原名后面也可追加类型或其他条件。
    const parts = text.split(/[\s+＋，,、]+/).filter(Boolean);
    for (let i = parts.length - 1; i > 0; i--) {
      const head = parts.slice(0, i).join(' '), normalized = qnorm(head);
      if (key === 'keyword' ? textRows(head).length :
        keywordIndex.match(normalized).some(t => matchesField(t, key) && t.forms.includes(normalized)))
        return [...typedTerms(prefix[0] + head), ...typedTerms(parts.slice(i).join(' '))];
    }
    if (key === 'keyword') return [{ key, text, explicitKeyword: true }];
    return [{ key, text, unmatched: true }];
  }
  if (key === 'show') return exact.map(t => showTerm(nodes[t.identity]));
  if (exact[0].field) return exact;
  if (key === 'episodeTitle' && exact.length === 1) return chooseFor([], exact[0]);
  if (key === 'episodeTitle' || (key === 'person' && exact.length > 1))
    return [{ key, text, exactField: true }];
  return [{ key, text: exact[0].text }];
}
function typedTerms(word) {
  const parts = word.split(fieldBreak);
  if (parts.length > 1) return parts.flatMap(typedTerms);
  const prefix = word.match(fieldPattern);
  if (prefix) return fieldTerms(word, prefix);
  const keyword = { key: 'keyword', text: word };
  const token = qnorm(word);
  // 文件编号、规格和明确的枚举仍沿用原来的输入方式。
  const matches = keywordIndex.match(token);
  const spec = matches.find(t => t.forms.includes(token) &&
    (vfKeys.includes(t.key) || t.key === 'guest' || t.key === 'file' || t.field === 'medium'));
  if (spec) return [spec];
  if (groups.includes(word)) return [{ key: 'type', text: word }];
  if (!/^\d+$/.test(token) && textRows(word, matches).length) return [keyword];
  // 附加资源类型时先确定原文字词的范围，避免同名片名抢先被解释为唯一目标。
  const suffix = assetKinds.find(k => word.endsWith(k));
  if (suffix) {
    const head = word.slice(0, -suffix.length).replace(/[\s+＋，,、]+$/, '');
    if (head && textRows(head).length)
      return [{ key: 'keyword', text: head }, { key: 'type', text: suffix }];
  }
  // 保留已有组合语法（如「第1季 第5集 正片 4K」）。普通人名仍按未指定字段查找。
  const p = actorQuery(word);
  if (p && !p.error) {
    const parsed = termsFor(asView(p, word));
    if (p.sameEpisode || p.zGroup) return parsed;
    if (parsed.length) return parsed.map(t => t.key === 'person' ? { key:'keyword', text:t.text } : t);
  }
  const tokens = word.split(/[\s+＋，,、]+/).filter(Boolean);
  if (tokens.length > 1) return tokens.flatMap(typedTerms);
  return [keyword];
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
  if (!st.autoLevel) st.tab = st.type;
  st.sort = sort;
  if (screening()) st.mode = 'B';
  if (verActive(st)) st.mode = 'A';
  if (kindFor(st) === '集') st.limit = 60;
  document.body.classList.remove('menu');
  render();
}
