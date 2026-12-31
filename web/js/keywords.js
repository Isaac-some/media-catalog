'use strict';
const termKinds = {
  ...fxEnums,
  ...fxSearch,
  csv: 'CSV',
  keyword: '关键词',
  quality: '清晰度',
  edition: '特殊格式',
  sameEpisode: '演员范围',
  complete: '覆盖范围',
  show: '片名',
  person: '演员',
  genre: '题材',
  role: '角色',
  guest: '名单',
  type: '资源类型',
  season: '季号',
  episode: '集号',
  year: '年份',
  fmt: '格式',
  width: '宽度',
  height: '高度',
  episodeTitle: '集名',
  file: '原件',
  invalid: '未识别',
};
const seasonText = (num) => (num === 0 ? '特别篇' : '第' + num + '季');
const compareTerms = new Intl.Collator('zh-CN').compare;
const describe = (t) => termKinds[t.key] + ' · ' + t.text;
const termId = (t) => t.key + '|' + (t.key === 'show' ? t.identity ?? t.text : t.text);
function showTerm(w) {
  const name = w.name,
    year = w.date?.slice(0, 4),
    category = isMovie(w) ? '电影' : '电视剧',
    same = showNames.get(qnorm(name)) || [];
  const label = same.length < 2 ? name : name + '（' + [year, category].filter(Boolean).join(' · ') + '）';
  const clash = same.some((other) => other !== w && other.kind === w.kind && other.date?.slice(0, 4) === year);
  return { key: 'show', text: clash ? label + ' ' + w.key : label, identity: w.key };
}
const uniqueTerms = (ts) => Array.from(new Map(ts.map((t) => [termId(t), t])).values());
function termsFor(s) {
  if (s.parseError) return [{ key: 'invalid', text: s.raw || s.q }];
  const a = [],
    add = (key, text) => {
      if (text) a.push({ key, text });
    },
    n = s.node;
  // 复用演员和作品的检索逻辑时，仍保留用户输入的原词和范围。
  const inferred = s.words.find(w => w.title)?.title;
  for (const v of s.actorNames) {
    const word = s.words.find(w => w.person === v || w.people?.includes(v));
    if (word) a.push(word.term);
    else add('person', v);
  }
  for (const w of s.words) if (!w.person && !w.people) a.push(...(w.terms || [w.term]));
  if (s.zGroup === 'guest') add('guest', '客串');
  for (const v of s.subjects || []) {
    const w = nodes[v]?.lv === 0 ? nodes[v] : works.find((item) => item.name === v);
    if (w) {
      if (!n && inferred !== w.key) a.push(showTerm(w));
    } else add(lookupGenres.some(([, g]) => g === v) ? 'genre' : 'role', v);
  }
  if (n && inferred !== n.show.key) a.push(showTerm(n.show));
  const sn = n?.lv === 2 ? n.parent.num : n?.lv === 1 ? n.num : s.seasonNo;
  const en = n?.lv === 2 ? n.num : s.episodeNo;
  if (sn != null && !(n && n.key === s.omitSeasonAt)) add('season', seasonText(sn));
  if (en != null) add('episode', '第' + en + '集');
  if (s.year) add('year', s.year + '年');
  if (s.fileId) add('file', s.fileId);
  // 资源页签只切换视图，不能变成下次搜索或打开筛选时的限定条件。
  if (!s.autoLevel && s.type !== '全部') add('type', s.type);
  if (s.width) add('width', '宽度' + s.op + s.width);
  if (s.height) add('height', '高度' + s.hOp + s.height);
  if (s.fmt) add('fmt', s.fmt.toUpperCase());
  a.push(...vfTerms(s));
  return normalizedTerms(uniqueTerms(a).map(t => {
    if ((t.key === 'person' && s.actorAny) || (t.key === 'role' && s.roleAny))
      return { ...t, relation: 'any' };
    const item = fxCache?.byKey.get(t.key);
    if (item?.field === 'genre') return { key: 'genre', text: item.name, relation: t.relation };
    return t;
  }));
}
const termText = (ts) =>
  ts.map((t) => {
    if (t.key === 'role') return '角色' + t.text;
    if (t.key === 'file') return '原件编号' + t.text;
    return t.text;
  }).join(' ');
function queryText() {
  return st.raw ?? termText(termsFor(st));
}
function tags() {
  return st.sort !== '默认顺序'
    ? '<div class="terms">' + btn('remove:sort', esc(st.sort) + ic('X', 13), 'tag') + '</div>'
    : '';
}
function searchTerms(terms, sort = '默认顺序', raw = termText(terms)) {
  const p = vfPlan(terms);
  if (!p || p.error) {
    selToast(p?.error || '请核对检索条件');
    return;
  }
  search(raw, p, sort);
}
const singleTerm = new Set([
  'csv',
  'season',
  'episode',
  'year',
  'width',
  'height',
  'file',
  'fx_rating',
  'fx_year',
  'fx_runtime',
  'fx_episodes',
]);
function mergeTerms(existing, added) {
  const overwrite = new Set(added.map((t) => t.key).filter((k) => singleTerm.has(k)));
  const keep = existing.filter((t) => t.key !== 'invalid' && !overwrite.has(t.key));
  return normalizedTerms(uniqueTerms([...keep, ...added]));
}
// 当前目录的本地词条索引。服务端模式按输入、已有条件和游标分批查询。
function makeKeywordIndex() {
  const rows = new Map(),
    postings = new Map(),
    groups = new Map();
  function add(key, text, identity = text, w = null, attrs = {}) {
    if (!text || !String(text).trim()) return;
    const id = key + '|' + identity;
    if (!rows.has(id)) rows.set(id, { key, text, identity, refs: new Set(), ...attrs });
    const r = rows.get(id);
    if (w) r.refs.add(w.key);
    return r;
  }
  function list(key, values) {
    for (const t of values) add(key, t);
  }
  list('type', assetKinds);
  add('type', '正片').alias = ['正篇'];
  add('type', '预告片').alias = ['预告'];
  if (!localCatalog) add('type', '预览片段').alias = ['片段', '在线播放', '预览'];
  for (const w of works) for (const genre of w.genres) add('genre', genre, genre, w);
  list(
    'year',
    years.map((y) => y + '年'),
  );
  list('fmt', uniq([...DATA.files, ...clips].map((f) => f.fmt?.toUpperCase()).filter(Boolean)));
  list('guest', ['客串']);
  list('quality', verValues('quality'));
  list('edition', verValues('edition'));
  list('sameEpisode', ['同集']);
  for (const it of fxIndex()) {
    if (it.field === 'genre') continue;
    termKinds[it.key] = it.kind;
    add(it.key, it.text, it.identity, null, it);
  }
  for (const [k, vs] of [
    ['width', [1280, 1920, 2000, 3840]],
    ['height', [720, 1080, 1920, 2160]],
  ])
    list(
      k,
      vs.map((v) => termKinds[k] + '≥' + v),
    );
  for (const w of works) {
    add('show', w.name, w.key, w, {
      detail: [isMovie(w) ? '电影' : '电视剧', w.date?.slice(0, 4), w.alt !== w.name && w.alt]
        .filter(Boolean).join(' · '),
      alias: [...showAliases(w), w.key, w.tmdb, w.imdb, w.tmdb && 'TMDB ' + w.tmdb, w.imdb && 'IMDb ' + w.imdb],
    });
    for (const n of w.deep) {
      if (!n.isNode) continue;
      if (n.lv === 1) add('season', seasonText(n.num), n.num, w);
      if (n.lv === 2) {
        add('episode', '第' + n.num + '集', n.num, w);
        if (n.name && !/^第\s*\d+\s*集$/.test(n.name))
          add('episodeTitle', n.name, n.key, w, {
            node: n,
            detail: w.name + ' · ' + seasonText(n.parent.num) + ' 第' + n.num + '集',
            alias: [n.key, n.tmdb, n.imdb, imdbOf(n).标题],
          });
      }
      for (const a of castOf(n)) {
        const person = namesById.get(actorId(a)) || a.name;
        const actor = add('person', person, actorId(a), w, { alias: [actorId(a)] });
        if (!actor) continue;
        for (const alias of [a.name, a.en, a.name.replace(/（编号 [^）]+）$/, '')]) {
          if (alias && !actor.alias.includes(alias)) actor.alias.push(alias);
        }
        if (a.role?.trim() && qnorm(a.role).length) {
          const role = add('role', a.role.trim(), [w.key, qnorm(a.role)].join('|'), w, {
            show: w.name,
            showKey: w.key,
            people: new Set(),
          });
          role.people.add(actorId(a));
          role.detail = w.name + ' · ' + (role.people.size > 1 ? role.people.size + ' 位演员' : person);
        }
      }
    }
  }
  for (const f of [...DATA.files, ...clips])
    add('file', f.id, f.id, nodes[f.key].show, { detail: nodes[f.key].show.name + ' · ' + f.kind });
  for (const r of rows.values()) {
    if (!groups.has(r.key)) groups.set(r.key, []);
    groups.get(r.key).push(r);
    r.forms = uniq([r.text, ...(r.alias || [])].filter(Boolean).map(qnorm));
    for (const ch of new Set(r.forms.join(''))) {
      if (!postings.has(ch)) postings.set(ch, new Set());
      postings.get(ch).add(r);
    }
  }
  return {
    groups,
    match(k) {
      const sets = Array.from(new Set(k), (ch) => postings.get(ch));
      if (!sets.length || sets.some((v) => !v)) return [];
      if (k.length === 1) return [...sets[0]];
      sets.sort((a, b) => a.size - b.size);
      return [...sets[0]].filter((r) => r.forms.some((form) => form.includes(k)));
    },
  };
}
// 未指定字段的词从索引取全部文字候选。一个词命中多处取并集，追加条件再取交集。
function textRows(value, matches = keywordIndex.match(qnorm(value))) {
  return matches.filter((r) =>
    ['show', 'person', 'role', 'episodeTitle', 'genre'].includes(r.key) || r.owners);
}
function compileWord(term, canOpenWork = false, inferActor = true) {
  if (term.key === 'csv') return { term, ...term.targets };
  const rows = term.unmatched ? [] : term.exactField
    ? textRows(term.text).filter(t => t.key === term.key && t.forms.includes(qnorm(term.text)))
    : keywordRows(term);
  // 唯一匹配时仍提供人物片单或作品详情。其余情况使用下方的多字段归属。
  if (inferActor && rows.length === 1 && rows[0].key === 'person') return { term, person: rows[0].text };
  if (canOpenWork && rows.length === 1 && rows[0].key === 'show') return { term, title: rows[0].identity };
  return { term, ...wordTargets(rows) };
}
function wordTargets(rows) {
  const owners = new Set(), cast = new Map(), works = new Set();
  for (const row of rows) {
    for (const id of row.refs) works.add(id);
    if (row.key === 'person') {
      const actor = { actorNames: [row.text] };
      for (const id of row.refs) {
        if (!cast.has(id)) cast.set(id, []);
        cast.get(id).push(actor);
      }
    } else if (row.key === 'episodeTitle') owners.add(row.identity);
    else for (const id of row.owners || row.refs) owners.add(id);
  }
  return { owners, cast, works };
}
function wordMatches(word, n, use) {
  // 唯一人名或片名已经交给作品和演员条件，不能再次放宽。
  if (word.person || word.title || word.people || word.inactive) return true;
  if (word.files) return !!use && word.files.has(use.id);
  const { owners, cast } = word;
  if (owners.has(n.show.key) || owners.has(n.key) || (n.lv === 2 && owners.has(n.parent.key))) return true;
  return cast.get(n.show.key)?.some((actor) => actorMatch(n, use, actor)) || false;
}
const batchSize = 10;
let termOptions = [],
  showMoreTerms = null;
let stagedPicker = null;
function vfScope(terms) {
  const restricted = terms.length > 0;
  if (!restricted) return { restricted, scope: new Set() };
  const plan = vfPlan(terms);
  if (!plan || plan.error) return { restricted, scope: new Set() };
  const s = asView(plan, '');
  const scope = new Set(
    works
      .filter(
        (w) =>
          (!s.node || s.node.show === w) &&
          (!s.query || matchesWork(w, s)) &&
          (!s.year || w.date?.startsWith(s.year)) &&
          (s.node || w).deep.some((x) => valid(x, s.node || w, '全部', s)),
      )
      .map((w) => w.key),
  );
  return { restricted, scope, actorCount: actorUnion(s) ? 1 : s.actorNames.length };
}
function addTerm(pre = null, only = '') {
  stagedPicker = pre;
  const before = pre || baseTerms();
  const existing = new Set(before.map(termId));
  const { scope, restricted, actorCount = 0 } = vfScope(before);
  const valid = (t) =>
    !existing.has(termId(t)) &&
    (t.key !== 'guest' || actorCount > 0) &&
    (t.key !== 'sameEpisode' || actorCount > 1);
  const overlap = (r) => (restricted && r.refs ? [...r.refs].filter((id) => scope.has(id)).length : 0);
  const fields = ['person', 'show', 'role', 'episodeTitle', 'file'];
  const button = (t, tip, isResult = false) => {
    const pos = termOptions.push(t) - 1;
    const prior = singleTerm.has(t.key) && before.find((b) => b.key === t.key);
    const hint = prior ? '替换「' + prior.text + '」' : tip || describe(t);
    const body = isResult
      ? '<small>' +
        termKinds[t.key] +
        '</small><strong>' +
        esc(t.text) +
        '</strong><span>' +
        esc(tip || '') +
        '</span>' +
        ic('Plus', 15)
      : esc(t.text);
    return btn(
      'termChoice:' + pos,
      body,
      'termChoice' + (isResult ? ' termResult' : ''),
      t.text,
      'title="' + esc(hint) + '" data-field="' + t.key + '" data-id="' + esc(t.identity ?? t.text) + '"',
    );
  };
  openPanel(
    'pop termPop',
    head(
      only ? '搜索' + (termKinds[only] || { director: '导演', company: '制作公司' }[only]) : '添加检索条件',
    ) +
      '<div class="mBody">' +
      (before.length
        ? '<div class="termBefore">已选条件　' +
          before.map((t) => '<span>' + esc(describe(t)) + '</span>').join('') +
          '</div>'
        : '') +
      '<label class="termField">' +
      ic('Search', 18) +
      '<input id="termInput" aria-label="搜索条件" autocomplete="off" placeholder="输入演员、片名、角色、集名或编号"></label><div id="termOptions" aria-live="polite"></div></div>',
  );
  const input = $('#termInput'),
    options = $('#termOptions');
  if (only) input.placeholder = only === 'person' ? '输入演员姓名、原名或编号' : '输入部分名称或编号';
  let focus = 0,
    matched = [],
    limit = batchSize,
    composingWord = false;
  function home() {
    const group = (label, items) =>
      items.length
        ? '<div class="termRow"><b>' +
          label +
          '</b><div>' +
          items.map((t) => button(t)).join('') +
          '</div></div>'
        : '';
    const values = (k) => (keywordIndex.groups.get(k) || []).filter(valid);
    const nearby = (k) =>
      values(k)
        .filter((t) => !restricted || overlap(t))
        .sort((a, b) => overlap(b) - overlap(a) || b.refs.size - a.refs.size)
        .slice(0, 5);

    const example = actorMode()
      ? '输入姓名可查合作演员，输入片名可查关联作品。'
      : '输入名称查找库内词条，或直接选择下方条件。';
    return (
      '<div class="termHint">' +
      example +
      '</div>' +
      group('素材类型', values('type')) +
      group('题材', values('genre')) +
      group('清晰度', values('quality')) +
      group('特殊格式', values('edition')) +
      group('名单', values('guest')) +
      group('首播年份', values('year').slice(0, 6)) +
      group('季号', values('season').slice(0, 6)) +
      group('集号', values('episode').slice(0, 5)) +
      group('格式', values('fmt')) +
      '<form id="numericTerm"><select id="sizeKind" aria-label="数值类型"><option value="width">宽度</option><option value="height">高度</option><option value="year">首播年份</option></select><select aria-label="比较方式" id="sizeOp"><option>≥</option><option>≤</option><option>=</option><option>&gt;</option><option>&lt;</option></select><input id="sizeValue" type="number" required min="1" step="1" placeholder="像素" aria-label="筛选数值"><button class="primary" type="submit">添加</button></form>'
    );
  }
  function showResults(more = false) {
    const old = more ? options.scrollTop : 0;
    termOptions = [];
    const rows = matched
      .slice(0, limit)
      .map((t) => {
        let detail = t.detail || '';
        const prior = singleTerm.has(t.key) && before.find((b) => b.key === t.key);
        if (prior) detail = '替换「' + prior.text + '」';
        else if (t.key === 'person') {
          const shared = overlap(t);
          detail =
            (shared ? (actorMode() ? '同剧 ' : '关联 ') + shared + ' 部 · ' : '') +
            [...t.refs]
              .sort((a, b) => Number(scope.has(b)) - Number(scope.has(a)))
              .slice(0, 2)
              .map((k) => nodes[k].name)
              .join('、');
          if (peopleByName.get(t.text)?.size > 1) detail += ' · 编号 ' + t.identity;
        }
        return button(t, detail, true);
      })
      .join('');
    const header =
      '<div class="matchHead"><b>匹配词条</b><span>' +
      (restricted ? '优先显示与已选条件有关的词条' : '选择词条后加入当前检索') +
      '</span></div>';
    options.innerHTML =
      header +
      rows +
      (limit < matched.length || remoteMore
        ? btn('termMore', '加载更多' + ic('ChevronDown', 14), 'moreWords')
        : '');
    options.scrollTop = old;
    $$('.termResult')[focus]?.classList.add('active');
  }
  let req,
    remoteMore = false,
    offset = 0,
    running = false;
  const remote = window.catalogApi && fields.includes(only);
  async function nextPage(reset) {
    if (!input.isConnected || running) return;
    req = new AbortController();
    const { signal } = req;
    running = true;
    try {
      do {
        const params = new URLSearchParams({ q: input.value.trim(), field: only, limit: batchSize, offset });
        if (restricted && scope.size) params.set('works', [...scope].slice(0, 200).join(','));
        const response = await fetch('./api/suggest?' + params, { signal });
        if (!response.ok) throw Error('词条查询暂不可用');
        const data = await response.json();
        if (signal.aborted || !input.isConnected) return;
        offset += data.items.length;
        remoteMore = data.hasMore;
        matched.push(
          ...data.items
            .map((t) => ({ ...t, refs: new Set(t.refs), node: t.nodeKey ? nodes[t.nodeKey] : undefined }))
            .filter(valid),
        );
      } while (!matched.length && remoteMore);
      if (matched.length) showResults(!reset);
      else options.innerHTML = '<p class="noWord">没有匹配的新词条，已选条件会保留。</p>';
    } catch (e) {
      if (!signal.aborted) options.innerHTML = '<p class="noWord">词条查询未完成，请重新输入。</p>';
    } finally {
      if (!signal.aborted) running = false;
    }
  }
  showMoreTerms = async () => {
    if (!modal.open || !input.isConnected || running || (!remoteMore && limit >= matched.length)) return;
    focus = Math.min(limit, matched.length);
    limit += batchSize;
    if (remoteMore) await nextPage(false);
    else showResults(true);
    $$('.termResult')[focus]?.scrollIntoView({ block: 'nearest' });
  };
  function refresh() {
    req?.abort();
    running = false;
    remoteMore = false;
    offset = 0;
    limit = batchSize;
    focus = 0;
    termOptions = [];
    matched = [];
    options.scrollTop = 0;
    const word = input.value.trim(),
      key = qnorm(word);
    if (!word) {
      if (only) {
        options.innerHTML = '<p class="noWord">输入关键词查找，已选条件会保留。每次显示 10 条候选。</p>';
        return;
      }
      options.innerHTML = home();
      const kind = $('#sizeKind'),
        value = $('#sizeValue'),
        op = $('#sizeOp');
      kind.onchange = () => {
        const year = kind.value === 'year';
        op.hidden = year;
        op.disabled = year;
        value.placeholder = year ? '年份' : '像素';
        value.value = '';
        value.min = year ? 1000 : 1;
        value.max = year ? 9999 : 2147483647;
      };
      $('#numericTerm').onsubmit = (e) => {
        e.preventDefault();
        const k = kind.value,
          v = +value.value;
        const term = { key: k, text: k === 'year' ? v + '年' : termKinds[k] + op.value + v };
        closePanel();
        if (stagedPicker) {
          draft = mergeTerms(before, [term]);
          input.value = '';
          stayInBar();
        } else searchTerms(mergeTerms(before, [term]));
      };
      return;
    }
    if (remote) {
      options.innerHTML = '<p class="noWord">正在查找…</p>';
      return nextPage(true);
    }
    const priority = (t) => {
      const i = fields.indexOf(t.key);
      return i < 0 ? fields.length : i;
    };
    matched = keywordIndex
      .match(key)
      .filter((t) => valid(t) && (!only || t.key === only || t.field === only))
      .map((t) => ({
        t,
        n: overlap(t),
        exact: t.forms.includes(key),
        prefix: t.forms.some((f) => f.startsWith(key)),
      }))
      .sort(
        (a, b) =>
          Number(b.exact) - Number(a.exact) ||
          Number(!!b.n) - Number(!!a.n) ||
          priority(a.t) - priority(b.t) ||
          b.n - a.n ||
          Number(b.prefix) - Number(a.prefix) ||
          compareTerms(a.t.text, b.t.text),
      )
      .map((o) => o.t);
    if (!only && /^(?:宽|高[度≥≤=<>0-9]|第|[\d０-９])/.test(word)) {
      const plan = actorQuery(word);
      if (plan && !plan.error) {
        const ts = termsFor(asView(plan, word)).filter(valid);
        if (ts.length === 1 && ['width', 'height', 'year', 'season', 'episode'].includes(ts[0].key))
          matched = [ts[0], ...matched.filter((t) => termId(t) !== termId(ts[0]))];
      }
    }
    if (matched.length) showResults();
    else
      options.innerHTML =
        '<p class="noWord">' +
        (before.some((t) => qnorm(t.text) === key)
          ? '已经选择这个条件。'
          : word.includes('导演')
            ? '请在「筛选」的更多作品条件中查找已采集的导演。'
            : '没有匹配的词条。换个关键词试试，已选条件会保留。') +
        '</p>';
  }
  input.addEventListener('compositionstart', () => {
    composingWord = true;
  });
  input.addEventListener('compositionend', () => {
    composingWord = false;
    refresh();
  });
  input.oninput = () => {
    if (!composingWord) refresh();
  };
  input.onkeydown = (e) => {
    if (composingWord || e.isComposing || !termOptions.length || !input.value.trim()) return;
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault();
      if (e.key === 'ArrowDown' && focus === termOptions.length - 1 && (limit < matched.length || remoteMore))
        return showMoreTerms();
      focus = (focus + (e.key === 'ArrowDown' ? 1 : -1) + termOptions.length) % termOptions.length;
      $$('.termChoice').forEach((b, i) => b.classList.toggle('active', i === focus));
      $$('.termChoice')[focus]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      chooseTerm(focus);
    }
  };
  refresh();
  input.focus();
}
function chooseTerm(i) {
  const t = termOptions[i];
  if (!t) return;
  if (stagedPicker) {
    draft = chooseFor(stagedPicker, t);
    closePanel();
    input.value = '';
    stayInBar();
    return;
  }
  const next = chooseFor(termsFor(st), t);
  closePanel();
  searchTerms(next);
}
