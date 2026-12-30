'use strict';
const localCatalog = DATA.localCatalog === true;
const main = $('#main'),
  modal = $('#modal'),
  nav = $('#side'),
  input = $('#q');
const kinds = [
  '全部',
  '剧',
  '季',
  '集',
  '电影',
  '剧照',
  '海报',
  '预告片',
  '正片',
  '背景图',
  '人物照',
  '标志',
  '宣传片',
  '花絮',
  '短视频',
];
const vids = ['预告片', '正片', '宣传片', '花絮', '短视频'],
  isVideo = (x) => vids.includes(x.kind);

const nodes = {},
  records = {},
  all = [],
  works = [],
  groups = ['剧', '季', '集', '电影'];
const isMovie = n => n?.mediaType === 'movie';
const nf = (n) => n.toLocaleString('zh-CN'),
  norm = (s) =>
    String(s ?? '')
      .toLowerCase()
      .replace(/[\s·.,，：/《》\-]/g, '');
const uniq = (a) => Array.from(new Set(a)),
  family = (n) => (n ? (n.parent ? [...family(n.parent), n] : [n]) : []);
const label = (n) =>
  n.lv === 0
    ? n.name
    : n.lv === 1
      ? n.num
        ? '第 ' + n.num + ' 季'
        : '特别篇'
      : '第 ' + n.num + ' 集' + (n.name && !/^第\s*\d+\s*集$/.test(n.name) ? '《' + n.name + '》' : '');
const full = (n) => family(n).map(label).join(' / '),
  levelName = (n) => (n.lv === 2 ? '第 ' + n.num + ' 集' : label(n));
const fits = (w, v, op) =>
  !v || (!!w && { '≥': w >= v, '>': w > v, '=': w === v, '≤': w <= v, '<': w < v }[op]);
for (let n of DATA.nodes) {
  for (const field of ['date', 'name', 'alt', 'imdb', 'desc']) n[field] ??= '';
  for (const field of ['actors', 'guests', 'genres']) n[field] ??= [];
  if (levelData[n.key]?.IMDb编号) n.imdb = levelData[n.key].IMDb编号;
  const lv = n.key.split('_').length - 2,
    parent = lv ? nodes[n.key.slice(0, n.key.lastIndexOf('_'))] : null;
  Object.assign(n, {
    id: n.key,
    isNode: true,
    lv,
    parent,
    show: parent ? parent.show : n,
    kind: isMovie(n) ? '电影' : groups[lv],
    children: [],
    direct: [],
    deep: [n],
  });
  nodes[n.key] = records[n.id] = n;
  all.push(n);
  (parent ? parent.children : works).push(n);
}
for (const u of [...DATA.files, ...CLIP_INFO]) {
  let n = nodes[u.key],
    x = records[u.id];
  u.node = n;
  u.fmt = String(u.fmt || '').toLowerCase();
  if (u.demo && localCatalog) u.preview = u.previewSrc || '';
  if (u.demo && !localCatalog) u.tos = 'tos://demo-video-library/' + u.key + '/' + u.id + '.' + u.fmt;
  if (!x) {
    x = records[u.id] = { ...u, name: (u.person || u.kind) + ' · ' + u.id, uses: [] };
    all.push(x);
  }
  x.uses.push(u);
  n.direct.push(x);
}
for (const n of DATA.nodes.slice().reverse()) {
  n.direct = uniq(n.direct);
  n.deep = uniq([n, ...n.direct, ...n.children.flatMap((c) => c.deep)]);
  n.files = n.deep.filter((x) => !x.isNode);
  n.cover =
    n.lv === 0
      ? !localCatalog && n.key === 'tv_1396'
        ? 'B0026'
        : n.back
      : n.lv === 1
        ? n.poster || n.direct.find((x) => x.kind === '海报' && IMAGES[x.id])?.id
        : n.direct.find((x) => x.kind === '剧照' && x.id === n.still)?.id ||
          n.direct.find((x) => x.kind === '剧照' && IMAGES[x.id])?.id;
  n.cover = n.cover || (n.lv === 2 ? '' : n.show.back || n.show.poster);
}

const clean = () => ({
  // 返回上一步可找回当时的勾选。重新检索从空白开始，累计清单另存。
  batch: new Set(),
  qualities: [],
  editions: [],
  types: [],
  formats: [],
  complete: false,
  sameEpisode: false,
  fx: {},
  actorNames: [],
  parseError: '',
  inventory: false,
  episodeAll: false,
  q: '',
  raw: null,
  omitSeasonAt: '',
  autoLevel: false,
  fileId: '',
  seasonNo: null,
  episodeNo: null,
  subjects: [],
  query: '',
  shelf: '',
  baseQuery: null,
  zGroup: '',
  zCo: '',
  type: '全部',
  width: 0,
  op: '≥',
  height: 0,
  hOp: '≥',
  fmt: '',
  year: '',
  sort: '默认顺序',
  tab: '全部',
  direct: false,
  limit: 36,
});
const st = {
  ...clean(),
  node: null,
  mode: 'A',
  expanded: new Set(),
  picked: new Set(),
  history: [],
  focus: null,
};
let shownHits = [],
  available = [],
  allMatched = [],
  byKind = {},
  focusBefore,
  modalBack = '',
  activeItem,
  selectedList = [],
  suggestions = [],
  cursor = 0;
const escq = esc,
  kindOf = (x, k) => k === '全部' || (x.isNode ? x.kind === k : x.uses.some((u) => u.kind === k));
const titles = (n) =>
  [
    n.name,
    n.key,
    n.tmdb,
    full(n),
    label(n),
    ...(n.lv === 0
      ? [n.alt, n.imdb, imdbOf(n).标题, ...(n.aliases || [])]
      : n.lv === 2
        ? [
            n.imdb,
            imdbOf(n).标题,
            's' + String(n.parent.num).padStart(2, '0') + 'e' + String(n.num).padStart(2, '0'),
            '第' + n.parent.num + '季第' + n.num + '集',
          ]
        : []),
  ].filter(Boolean);
const matchActors = (w, q) =>
  q
    .split(/[，、,+＆&]/)
    .filter(Boolean)
    .every((term) =>
      w.actors.some((a) => [a.name, a.en, a.id, a.role].some((s) => norm(s).includes(norm(term)))),
    );
const contains = (p, n) => !p || n === p || n.key.startsWith(p.key + '_');
function matchesPart(n, s) {
  if (s.seasonNo != null && (n.lv === 0 || (n.lv === 1 ? n : n.parent).num !== s.seasonNo)) return false;
  return s.episodeNo == null || (n.lv === 2 && n.num === s.episodeNo);
}
function inQuery(n, x, u, s = st) {
  const w = n.show;
  if ((s.fileId && x.id !== s.fileId) || !matchesPart(n, s)) return false;
  if (s.year && w.date.slice(0, 4) !== s.year) return false;
  if (
    s.actorNames.length &&
    !s.inventory &&
    !(x.isNode ? matchesHere(n, s) : scopeEligible(n, s) || personHit(u, s))
  )
    return false;
  if (!s.query) return true;
  if (s.query.startsWith('file=')) return s.query.slice(5) === x.id;
  if (s.query.startsWith('node=')) return n.key === s.query.slice(5) && x.isNode;
  if (s.query.startsWith('scope=')) return contains(nodes[s.query.slice(6)], n);
  return s.query.startsWith('shows=') && matchesWork(w, s);
}
function eligible(x, u, s = st) {
  const n = u ? u.node : x,
    k = u ? u.kind : n.kind;
  if (
    !inQuery(n, x, u, s) ||
    (s.type !== '全部' && s.type !== k) ||
    (s.types.length && !s.types.includes(k)) ||
    !fxMatch(n, s.fx)
  )
    return false;
  if (s.sameEpisode && !s.inventory && (n.lv !== 2 || !s.actorNames.every((a) => hasDirect(n, a))))
    return false;
  if (s.formats.length && (!u || !s.formats.includes(u.fmt))) return false;
  if (verActive(s) && (!u || k !== '正片' || !verFileOK(u, s) || (s.complete && !verPass(n, s))))
    return false;
  if (u?.demo && !u.sampleSpec && (s.formats.length || s.fmt || s.width || s.height)) return false;
  if (s.width || s.height || s.fmt)
    return !!u && fits(u.w, s.width, s.op) && fits(u.h, s.height, s.hOp) && (!s.fmt || u.fmt === s.fmt);
  return true;
}
const within = (n, u, s = st) => (s.direct && n === s.node ? u.node === n : contains(n, u.node));
function valid(x, n, t = '全部', s = st) {
  if (x.isNode)
    return (
      (!s.direct || n !== s.node) && contains(n, x) && eligible(x, null, s) && (t === '全部' || x.kind === t)
    );
  return x.uses.some((u) => within(n, u, s) && eligible(x, u, s) && (t === '全部' || u.kind === t));
}
const activeUses = (x, s = st) =>
  x.uses.filter((u) => within(s.node, u, s) && eligible(x, u, s) && (s.tab === '全部' || u.kind === s.tab));
const scopeMatches = (n, s = st) => (n ? n.deep : all).filter((x) => valid(x, n, '全部', s));
let hitOrder = new Map();
const hitIn = (n) => n.deep.filter(x => hitOrder.has(x) && valid(x, n, st.tab))
  .sort((a,b) => hitOrder.get(a) - hitOrder.get(b));
const kindFor = (s) => (s.tab === '全部' ? s.type : s.tab);
function asView(plan, raw) {
  const {
    omitSeasonAt,
    autoLevel,
    ids,
    node,
    actorNames,
    zGroup,
    zCo,
    year,
    type,
    width,
    op,
    height,
    hOp,
    fmt,
    q,
    fileId,
    seasonNo,
    episodeNo,
    subjects,
  } = plan;
  return {
    ...clean(),
    qualities: plan.qualities || [],
    editions: plan.editions || [],
    formats: plan.formats || [],
    types: plan.types || [],
    complete: !!plan.complete,
    sameEpisode: !!plan.sameEpisode,
    fx: plan.fx || {},
    query: ids ? 'shows=' + ids.join(',') : '',
    node: nodes[node] || null,
    omitSeasonAt,
    autoLevel,
    q,
    raw,
    actorNames,
    zGroup,
    zCo,
    year,
    type,
    width,
    op,
    height,
    hOp,
    fmt,
    fileId,
    seasonNo,
    episodeNo,
    subjects,
  };
}
function relatedFiles(s) {
  const type = kindFor(s);
  if (
    !s.actorNames.length ||
    s.inventory ||
    s.sameEpisode ||
    verActive(s) ||
    (!kinds.includes(type) || type === '全部' || groups.includes(type)) ||
    type === '人物照'
  )
    return [];
  const stock = { ...s, inventory: true };
  return (s.node ? s.node.files : all).filter((x) => !x.demo && !x.isNode && valid(x, s.node, type, stock));
}
function roster(s) {
  return works.filter(
    (w) =>
      fxWorkMatch(w, s.fx) &&
      (!s.node || s.node.show === w) &&
      (!s.query || matchesWork(w, s)) &&
      (!s.year || w.date.startsWith(s.year)) &&
      ((s.seasonNo == null && s.episodeNo == null) || w.deep.some((n) => n.isNode && matchesPart(n, s))),
  );
}
function planSummary(plan) {
  const s = asView(plan, ''),
    hits = scopeMatches(s.node, s),
    kind = kindFor(s);
  if (s.actorNames.length) {
    const related = hits.length ? [] : relatedFiles(s);
    const first = '名单关联 ' + roster(s).length + ' 部';
    if (related.length) return first + ' · 直接命中 0 · 关联' + kind + ' ' + nf(related.length) + ' 张';
    return first + ' · ' + (kind === '全部' ? '' : kind + ' ') + '命中 ' + nf(hits.length) + ' 条';
  }
  return (s.node ? full(s.node) : kind === '全部' ? '组合筛选' : kind) + ' · ' + nf(hits.length) + ' 条';
}
let related = [],
  rosterList = [];
const usingRelated = (x) => !shownHits.length && related.includes(x);
const shownUses = (x) =>
  st.episodeAll && st.node?.lv === 2
    ? x.uses.filter((u) => u.node === st.node)
    : activeUses(x, usingRelated(x) ? { ...st, inventory: true } : st);
const sorted = (arr) => {
  const priority = localCatalog ? [] : ['B0574', 'T0117', 'T0026', 'B0283', 'T0078', 'T0001', 'B0102'];
  const rank = (x) => (priority.includes(x.id) ? priority.indexOf(x.id) : 20);
  return arr
    .slice()
    .sort((a, b) =>
      st.sort === '宽度从大到小'
        ? (b.w || 0) - (a.w || 0)
        : st.sort === '宽度从小到大'
          ? (a.w || 0) - (b.w || 0)
          : rank(a) - rank(b),
    );
};
const life = (n) => (n.lv === 0 ? n.children.reduce((z, i) => z + i.children.length, 0) : n.children.length);
const spec = (x) => (x.w && x.h ? x.w + ' × ' + x.h : '尺寸未知');
const media = (id, c = '', big = false) => {
  id = records[id]?.previewId || id;
  return IMAGES[id] ? img(id, c, big) : '';
};
function poster(x) {
  if (x.isNode) return x.lv === 0 ? x.poster : x.cover;
  if (x.previewId || IMAGES[x.id]) return x.previewId || x.id;
  const art = x.node.direct.filter((f) => f.kind === '剧照');

  if (localCatalog) return '';
  if (x.kind === '短视频') return x.node.show.children[0]?.cover || x.node.cover;
  if (x.kind === '正片' && art.length > 1 && x.quality?.startsWith('1080')) return art[1].id;
  return x.node.cover;
}
const pathFor = (x) => (x.isNode ? full(x) : full((activeUses(x)[0] || x.uses[0]).node));
function getKinds(arr) {
  const s = st.type === '全部' ? st : { ...st, type: '全部', tab: '全部' };
  const set = s === st ? arr : scopeMatches(st.node, s);
  const counts = Object.fromEntries(kinds.map((k) => [k, 0]));
  counts['全部'] = set.length;
  for (const x of set) {
    if (x.isNode) {
      counts[x.kind]++;
      continue;
    }
    const uses =
      x.uses.length === 1
        ? [x.uses[0].kind]
        : uniq(x.uses.filter((u) => within(s.node, u, s) && eligible(x, u, s)).map((u) => u.kind));
    for (const k of uses) counts[k]++;
  }
  return counts;
}
const currentTitle = () => (st.node ? label(st.node) : st.shelf ? '新入库作品' : '全部作品');
function buildCounts() {
  verMemo.clear();
  allMatched = scopeMatches(null);
  available = st.node ? scopeMatches(st.node) : allMatched;
  byKind = getKinds(available);
  shownHits = sorted(available.filter((x) => valid(x, st.node, st.tab)));
  hitOrder = new Map(shownHits.map((x, i) => [x, i]));
  rosterList = actorMode()
    ? roster(st).filter(
        (w) =>
          !st.sameEpisode || w.deep.some((x) => x.lv === 2 && st.actorNames.every((a) => hasDirect(x, a))),
      )
    : [];
  related = screening() || shownHits.length ? [] : sorted(relatedFiles(st));
  updateResultKeys();
}
