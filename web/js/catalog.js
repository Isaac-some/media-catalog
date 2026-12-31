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
  ...(!localCatalog ? ['预览片段'] : []),
  '正片',
  '背景图',
  '人物照',
  '标志',
  '宣传片',
  '花絮',
  '短视频',
];
const vids = ['预览片段', '预告片', '正片', '宣传片', '花絮', '短视频'],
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
const inBounds = (value, [min, max]) =>
  !!value && Number.isFinite(+value) && (min == null || value >= min) && (max == null || value <= max);
const fits = (w, v, op) =>
  Array.isArray(v) ? inBounds(w, v) : !v || (!!w && { '≥': w >= v, '>': w > v, '=': w === v, '≤': w <= v, '<': w < v }[op]);
for (let n of DATA.nodes) {
  for (const field of ['date', 'name', 'alt', 'imdb', 'desc']) n[field] ??= '';
  for (const field of ['actors', 'guests', 'genres']) n[field] ??= [];
  // Match by level and provider ID. Never fill an episode with a parent's description.
  const overview = levelData[n.key]?.tmdbOverview;
  if (!n.desc && overview && String(overview.id) === String(n.tmdb)) {
    n.desc = overview.text;
    n.descLang = overview.lang;
  }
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
  if (u.demo && !localCatalog) {
    if (u.bvid) {
      u.tos = 'tos://demo-video/' + n.mediaType + '/' + n.tmdb + '.mp4';
      u.previewId = n.back || n.poster;
    } else u.tos = 'tos://demo-video-library/' + u.key + '/' + u.id + '.' + u.fmt;
  }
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
  searched: false,
  workPage: 0,
  expanded: new Set(),
  qualities: [],
  editions: [],
  types: [],
  formats: [],
  complete: false,
  sameEpisode: false,
  actorAny: false,
  roleAny: false,
  roleActors: null,
  fx: {},
  actorNames: [],
  words: [],
  filterHints: [],
  logicTest: null,
  logicDraft: null,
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
  zGroup: '',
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
  picked: new Set(),
  history: [],
};
let shownHits = [],
  available = [],
  featureHits = [],
  byKind = {},
  focusBefore,
  modalBack = '',
  activeItem,
  selectedList = [];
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
const contains = (p, n) => !p || n === p || n.key.startsWith(p.key + '_');
function matchesPart(n, s) {
  if (s.seasonNo != null && (n.lv === 0 || (n.lv === 1 ? n : n.parent).num !== s.seasonNo)) return false;
  return s.episodeNo == null || (n.lv === 2 && n.num === s.episodeNo);
}
// 作品名单由 actorQuery 核对。公共素材按作品归属命中，人物照和单集文件各自核对。
const sharedArtwork = new Set(['海报', '背景图', '标志']);
function actorMatch(n, use, s) {
  if (!use) return matchesHere(n, s);
  if (use.kind === '人物照') return personHit(use, s);
  if (n.lv === 2) return scopeEligible(n, s);
  return inActorScope(s, name => hasActor(n.show, name)) &&
    (sharedArtwork.has(use.kind) || (n.lv === 0 && use.kind === '预览片段'));
}
function inQuery(n, x, u, s = st) {
  const w = n.show;
  if ((s.fileId && x.id !== s.fileId) || !matchesPart(n, s)) return false;
  if (s.year && w.date.slice(0, 4) !== s.year) return false;
  if (s.query && !matchesWork(w, s)) return false;
  if (s.words.some((word) => !wordMatches(word, n, u))) return false;
  return !s.actorNames.length || s.inventory || actorMatch(n, u, s);
}
function eligible(x, u, s = st) {
  if (s.logicTest) return s.logicTest(x,u);
  const n = u ? u.node : x,
    k = u ? u.kind : n.kind;
  if (
    (s.type !== '全部' && s.type !== k) ||
    (s.types.length && !s.types.includes(k)) ||
    !inQuery(n, x, u, s) ||
    !fxMatch(n, s.fx)
  )
    return false;
  if (s.sameEpisode && !s.inventory && (n.lv !== 2 || !s.actorNames.every((a) => hasDirect(n, a))))
    return false;
  if (!verActive(s)) return matchesFileSpec(u, s);
  return !!u && k === '正片' && verFileOK(u, s) && (!s.complete || verPass(n, s));
}
const within = (n, u, s = st) => (s.direct && n === s.node ? u.node === n : contains(n, u.node));
function valid(x, n, t = '全部', s = st) {
  if (x.isNode)
    return (
      (t === '全部' || x.kind === t) && (!s.direct || n !== s.node) && contains(n, x) && eligible(x, null, s)
    );
  return x.uses.some((u) => (t === '全部' || u.kind === t) && within(n, u, s) && eligible(x, u, s));
}
const activeUses = (x, s = st) =>
  x.uses.filter((u) => within(s.node, u, s) && eligible(x, u, s) && (s.tab === '全部' || u.kind === s.tab));
// 同一原件可以有多个用途。索引只缩小候选范围，每个用途仍要核对归属和条件。
const byType = new Map();
for (const x of all) {
  for (const k of x.isNode ? [x.kind] : uniq(x.uses.map((u) => u.kind))) {
    if (!byType.has(k)) byType.set(k, []);
    byType.get(k).push(x);
  }
}
function scopeMatches(n, s = st) {
  const pool = n ? n.deep : s.type === '全部' ? all : byType.get(s.type) || [];
  return pool.filter((x) => valid(x, n, '全部', s));
}
let hitOrder = new Map();
const hitIn = (n) => n.deep.filter(x => hitOrder.has(x) && valid(x, n, st.tab))
  .sort((a,b) => hitOrder.get(a) - hitOrder.get(b));
const kindFor = (s) => (s.tab === '全部' ? s.type : s.tab);
function asView({ ids, node, ...conditions }, raw) {
  return {
    ...clean(),
    ...conditions,
    query: ids ? 'shows=' + ids.join(',') : '',
    node: nodes[node] || null,
    raw,
  };
}
function roster(s) {
  return works.filter(
    (w) =>
      (!s.node || s.node.show === w) &&
      (!s.query || matchesWork(w, s)) &&
      (!s.year || w.date.startsWith(s.year)) &&
      s.words.every(word => !word.works || word.works.has(w.key)) &&
      fxWorkMatch(w, s),
  );
}
let rosterList = [];
const shownUses = (x) =>
  st.episodeAll && st.node?.lv === 2
    ? x.uses.filter((u) => u.node === st.node)
    : activeUses(x);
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
// 分类在已提交的结果内统计。只忽略当前浏览的页签，保留所有检索条件。
function getKinds(matches, s = st) {
  const counts = Object.fromEntries(kinds.map((k) => [k, 0]));
  counts['全部'] = matches.length;
  for (const x of matches) {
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
const currentTitle = () => (st.node ? label(st.node) : '全部作品');
function buildCounts() {
  verMemo.clear();
  available = scopeMatches(st.node);
  byKind = getKinds(available);
  shownHits = sorted(st.tab === '全部' || st.tab === st.type ? available : available.filter((x) => valid(x, st.node, st.tab)));
  hitOrder = new Map(shownHits.map((x, i) => [x, i]));
  rosterList = actorMode() ? roster(st) : [];
  updateResultKeys();
  featureHits = shownHits.filter((x) => x.kind === '正片' && resultKeys.has(expUseId(x)));
}
