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
  seasonTitle: '季名',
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
  if (s.logicDraft?.custom) return [...s.logicDraft.rows,...s.logicDraft.extras];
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
  if (s.fmt) add('fmt', s.fmt.toUpperCase());
  a.push(...vfTerms(s));
  return normalizedTerms(uniqueTerms(a).map(t => {
    const hint = s.filterHints?.find(h=>h.id===termId(t));
    if (hint) t = {...t,comparison:hint.comparison,roleOwner:hint.roleOwner};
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
      if (n.lv === 1) {
        add('season', seasonText(n.num), n.num, w);
        if (n.name && !showAliases(w).includes(n.name)) add('seasonTitle', n.name, n.key, w, {node:n, alias:[imdbOf(n).标题]});
      }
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
  const key = qnorm(value);
  return matches.filter(r => {
    if (!['show', 'person', 'role', 'seasonTitle', 'episodeTitle', 'genre'].includes(r.key) && !r.owners) return false;
    // 编号也在候选索引里，不能让片名「24」命中编号中包含 24 的所有人和作品。
    if (!/\d/.test(key)) return true;
    const names = r.key === 'show' ? showAliases(nodes[r.identity])
      : r.node ? [r.node.name, imdbOf(r.node).标题]
      : [r.name || r.text, ...(r.alias || []).filter(a => a !== r.staffId && a !== r.identity && !/^\d+$/.test(a))];
    return names.some(name => qnorm(name).includes(key));
  });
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
    } else if (row.key === 'episodeTitle' || row.key === 'seasonTitle') owners.add(row.identity);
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
