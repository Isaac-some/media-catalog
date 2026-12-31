'use strict';
const qnorm = (v) => norm(String(v ?? '').normalize('NFKC')).replace(/[、×+&；;|「」『』“”"'‘’【】():]/g, '');
const lookupCast = fullCast
  .flatMap((a) => [a.name, a.en].filter(Boolean).map((n) => [qnorm(n), a.name]))
  .filter(([n]) => n.length >= (localCatalog ? 1 : 2))
  .sort((a, b) => b[0].length - a[0].length);
const lookupRoles = uniq(
  works.flatMap((w) =>
    w.deep
      .filter((x) => x.isNode)
      .flatMap(castOf)
      .map((a) => a.role),
  ),
)
  .filter(Boolean)
  .flatMap((r) => [r, ...r.split(/[/（）]/)])
  .map(qnorm)
  .filter((t) => t.length >= 1)
  .sort((a, b) => b.length - a.length);
// 同名电影、剧集和翻拍版共用一个检索词。已点选的候选在 vfPlan 中按作品编号传入。
const showAliases = (w) => [w.name, w.alt, ...(w.aliases || []), imdbOf(w).标题].filter(Boolean);
const showNames = new Map();
for (const w of works) {
  for (const name of uniq(showAliases(w).map(qnorm))) {
    if (!name) continue;
    if (!showNames.has(name)) showNames.set(name, []);
    showNames.get(name).push(w);
  }
}
const lookupShows = [...showNames.keys()].sort((a, b) => b.length - a.length);
const lookupCollections = fxIndex()
  .filter((item) => item.field === 'collection')
  .flatMap((item) => item.forms.filter((name) => name && !showNames.has(name)).map((name) => [name, item]))
  .sort((a, b) => b[0].length - a[0].length);
const assetKinds = kinds.filter((k) => k !== '全部' && !groups.includes(k));
const catalogSpecs = localCatalog
  ? ['quality', 'edition', 'fmt']
      .flatMap((field) => {
        const files = field === 'fmt' ? [...DATA.files, ...CLIP_INFO] : CLIP_INFO.filter((f) => f.kind === '正片');
        return uniq(files.map((f) => f[field]))
          .map((value) => [qnorm(value), field, value])
          .filter(([token]) => token);
      })
      .sort((a, b) => b[0].length - a[0].length)
  : [];
const lookupGroups = { 单集客串名单: 'guest', 单集客串: 'guest', 客串演员: 'guest', 客串: 'guest' };
const lookupGenres = uniq(works.flatMap((w) => w.genres || []))
  .map((k) => [qnorm(k), k])
  .filter((v) => v[0])
  .sort((a, b) => b[0].length - a[0].length);
const episodeTitles = DATA.nodes
  .filter((n) => n.lv === 2 && !/^第\s*\d+\s*集$/.test(n.name) && qnorm(n.name).length >= 2)
  .map((n) => [qnorm(n.name), n])
  .sort((a, b) => b[0].length - a[0].length);
// 保留原来长词优先的次序，只比较首字符相同的候选。
const prefixes = (items) => {
  const buckets = new Map();
  for (const item of items) {
    const first = Array.isArray(item) ? item[0][0] : item[0];
    if (!buckets.has(first)) buckets.set(first, []);
    buckets.get(first).push(item);
  }
  return (text) => buckets.get(text[0]) || [];
};
const castStarting = prefixes(lookupCast);
const rolesStarting = prefixes(lookupRoles);
const titlesStarting = prefixes(episodeTitles);
const showsStarting = prefixes(lookupShows);
const number = (z) => {
  if (/^\d+$/.test(z)) return +z;
  const d = '零一二三四五六七八九';
  let n = 0,
    v = 0;
  for (let c of z.replaceAll('两', '二')) {
    if (c === '十' || c === '百') {
      n += (v || 1) * (c === '十' ? 10 : 100);
      v = 0;
    } else v = d.indexOf(c);
  }
  return n + v;
};
function actorQuery(q, selectedWorks = [], selectedPeople = [], relations = {}) {
  const fail = (error) => ({ error });
  // 原件编号允许短横线和点，须在关键词归一化之前核对原始编号。
  const idTerm = q.match(/(?:^|\s)(?:原件编号|素材编号|文件编号)(\S+)/);
  const rawId = idTerm?.[1] || q.trim();
  const recordId = filenameMap.get(rawId.toLowerCase());
  let fileId = recordId || '';
  if (idTerm && !fileId) return fail('库内未找到这个原件编号。');
  if (fileId) q = idTerm ? q.replace(idTerm[0], ' ') : '';
  // 保留数字间和年份前的边界，避免把「唐人街探案 2015」识别成续集「唐人街探案2」。
  let t = qnorm(q.normalize('NFKC')
    .replace(/(\d)[\s,，、+]+(?=\d)/g, '$1~')
    .replace(/(\S)[\s,，、+]+(?=(?:19|20)\d\d(?:年|\s|$))/g, (part, last, i, text) => {
      const left = qnorm(text.slice(0, i + 1));
      return lookupShows.some((name) => left.endsWith(name)) ? last + '~' : part;
    }));
  const qualities = [],
    editions = [];
  let complete = false,
    sameEpisode = false;
  let type = '全部',
    op = '≥',
    width = 0,
    height = 0,
    hOp = '≥',
    year = '',
    fmt = '',
    sn = null,
    en = null,
    scope = null,
    g = '',
    level = '';
  const stars = [...selectedPeople],
    given = [...selectedWorks],
    ambiguous = [],
    media = [],
    collections = [],
    genres = [],
    roles = [];
  const precedence = {
    '<=': '≤',
    '>=': '≥',
    以上: '≥',
    以下: '≤',
    至少: '≥',
    至多: '≤',
    不少于: '≥',
    不小于: '≥',
    不低于: '≥',
    不超过: '≤',
    不大于: '≤',
    小于: '<',
    大于: '>',
    高于: '>',
    低于: '<',
    等于: '=',
  };
  const comparison = '不少于|不小于|不低于|不超过|不大于|至少|至多|小于|大于|低于|高于|等于|>=|<=|[≤≥=><]';
  const sizeRe = new RegExp(
    '^(?:(?:素材高度|高度|高(?=[≥≤=><0-9])|素材宽度|宽度|宽|像素)(?:为|是)?(?:' +
      comparison +
      ')?\\d+(?:px|像素)?(?:以上|以下)?|(?:' +
      comparison +
      ')\\d+(?:px|像素)?(?:以上|以下)?|\\d+(?:px|像素)(?:以上|以下)?|\\d+(?:以上|以下))',
  );
  const sizeOp = new RegExp(comparison + '|以上|以下');
  while (t) {
    let v;
    const cut = (x) => {
      t = t.slice(x.length);
    };
    if (localCatalog && (v = catalogSpecs.find(([token]) => t.startsWith(token)))) {
      if (v[1] === 'quality') qualities.push(v[2]);
      else if (v[1] === 'edition') editions.push(v[2]);
      else {
        if (fmt && fmt !== v[2].toLowerCase()) return fail('请选择一种文件格式。');
        fmt = v[2].toLowerCase();
      }
      cut(v[0]);
      continue;
    }
    if ((v = t.match(/^(4k|1080p|杜比视界|普通版|同集|仅看全剧符合条件|仅看全季符合条件)/))) {
      if (v[0] === '同集') sameEpisode = true;
      else if (v[0].startsWith('仅看')) complete = true;
      else if (v[0] === '4k' || v[0] === '1080p') qualities.push(v[0] === '4k' ? '4K' : v[0]);
      else editions.push(v[0]);
      cut(v[0]);
      continue;
    }
    if (!localCatalog && (t.startsWith('视频演示') || t.startsWith('视频'))) {
      fmt = 'mp4';
      cut(t.startsWith('视频演示') ? '视频演示' : '视频');
      continue;
    }
    // 合集名称往往含第一部的片名，完整合集词条应先匹配。
    if ((v = lookupCollections.find(([name]) => t.startsWith(name)))) {
      collections.push(v[1]);
      cut(v[0]);
      continue;
    }
    // 例如「24」是作品原名，但「24集」「2400」仍然是集号或数值。
    if ((v = showsStarting(t).find((n) =>
      t.startsWith(n) && !(/^\d+$/.test(n) && /^[\d季集年]/.test(t.slice(n.length)))
    ))) {
      const matches = showNames.get(v);
      if (matches.length > 1) ambiguous.push(matches);
      else given.push(matches[0]);
      cut(v);
      continue;
    }
    if ((v = t.match(/^(电影|电视剧)/))) {
      const medium = fxIndex().find((item) => item.field === 'medium' && item.name === v[0]);
      if (!medium) return fail('当前目录没有收录' + v[0] + '。');
      media.push(medium);
      cut(v[0]);
      continue;
    }
    if ((v = castStarting(t).find(([n]) => t.startsWith(n)))) {
      stars.push(v[1]);
      cut(v[0]);
      continue;
    }
    if (!localCatalog && !t.startsWith('预览片段')) t = t.replace(/^(?:片段|在线播放|预览)/, '预览片段');
    if (t.startsWith('正篇')) t = '正片' + t.slice(2);
    if (t.startsWith('预告') && !t.startsWith('预告片')) t = '预告片' + t.slice(2);
    if ((v = assetKinds.find((k) => t.startsWith(k)))) {
      if (type !== '全部' && type !== v) return fail('一次只查一种素材用途，请保留一个类型。');
      type = v;
      cut(v);
      continue;
    }
    if ((v = Object.keys(lookupGroups).find((k) => t.startsWith(k)))) {
      g = lookupGroups[v];
      cut(v);
      continue;
    }
    if ((v = lookupGenres.find(([k]) => t.startsWith(k)))) {
      genres.push(v[1]);
      cut(v[0]);
      continue;
    }
    if ((v = t.match(sizeRe))) {
      const value = +v[0].match(/\d+/)[0],
        cmp = v[0].match(sizeOp)?.[0],
        next = precedence[cmp] || cmp || '≥';
      if (value < 1 || !Number.isSafeInteger(value)) return fail('请输入有效的素材宽度。');
      if (/^(?:素材)?高(?!于)/.test(v[0])) {
        if (height && (height !== value || hOp !== next)) return fail('一次只支持一个高度条件。');
        height = value;
        hOp = next;
        cut(v[0]);
        continue;
      }
      if (width && (width !== value || op !== next)) return fail('一次只支持一个宽度条件，请保留一个。');
      width = value;
      op = next;
      cut(v[0]);
      continue;
    }
    if (!localCatalog && (v = t.match(/^(?:原件编号|原件|素材编号|文件编号)?([btv]\d{4}|z[a-f0-9]{8})(?!\d)/))) {
      const id = filenameMap.get(v[1]);
      if (!id) return fail('样本中未找到这个原件编号。');
      if (fileId && fileId !== id) return fail('请一次查一个原件编号。');
      fileId = id;
      cut(v[0]);
      continue;
    }
    if ((v = t.match(/^(?:第)?([两一二三四五六七八九十百零0-9]+)(季|集)/)) || (v = t.match(/^(特别篇)/))) {
      const isSeason = v[2] !== '集',
        num = v[1] === '特别篇' ? 0 : number(v[1]);
      if ((isSeason ? sn : en) != null && (isSeason ? sn : en) !== num)
        return fail('请只指定一个季号和一个集号。');
      if (isSeason) sn = num;
      else en = num;
      cut(v[0]);
      continue;
    }
    if ((v = t.match(/^s(\d+)(?:e(\d+))?/)) || (v = t.match(/^e()(\d+)/))) {
      if ((v[1] && sn != null && sn !== +v[1]) || (v[2] && en != null && en !== +v[2]))
        return fail('请只指定一个季号和一个集号。');
      if (v[1]) sn = +v[1];
      if (v[2]) en = +v[2];
      cut(v[0]);
      continue;
    }
    if (
      (v = t.match(
        /^(tmdb|imdb|演员编号|人物编号|单集编号|作品编号|编号)?(?:id|编号)?(tt\d+|\d+|tv_\d+(?:_\d+){0,2}|movie_\d+)(年)?/,
      ))
    ) {
      let id = v[2],
        prefix = v[1],
        n = nodes[id] || DATA.nodes.find((n) => (n.tmdb && String(n.tmdb) === id) || n.imdb === id),
        a = fullCast.find((a) => String(a.id) === id);
      if (prefix === '演员编号' || prefix === '人物编号') {
        if (!a) return fail(localCatalog ? '库内未找到该演员编号。' : '样本中未找到该演员编号。');
        stars.push(a.name);
      } else if (!prefix && (v[3] || /^(?:19[5-9]\d|20\d{2})$/.test(id))) {
        if (year && year !== id) return fail('请只指定一个首播年份。');
        year = id;
      } else if (n) {
        if (
          (prefix === '单集编号' && n.lv !== 2) ||
          (prefix === '作品编号' && n.lv !== 0) ||
          (prefix === 'imdb' && !id.startsWith('tt')) ||
          (prefix === 'tmdb' && id.startsWith('tt'))
        )
          return fail('编号与所选类型不符，请核对后再试。');
        if (scope && n.lv && !contains(scope, n) && !contains(n, scope))
          return fail('这些编号不属于同一个季或集。');
        given.push(n.show);
        if (n.lv && (!scope || n.lv > scope.lv)) scope = n;
      } else if (a && !prefix) stars.push(a.name);
      else if (
        /^\d{3,4}$/.test(id) &&
        !prefix &&
        (type !== '全部' || assetKinds.some((k) => t.includes(k)))
      ) {
        if (width && width !== +id) return fail('一次只支持一个宽度条件。');
        width = +id;
      } else return fail(localCatalog ? '库内未找到该编号。' : '样本中未找到该编号。');
      cut(v[0]);
      continue;
    }
    if ((v = t.match(/^(jpeg|jpg|png|svg|webp|mp4|mkv)/))) {
      const form = v[1] === 'jpeg' ? 'jpg' : v[1];
      if (fmt && fmt !== form) return fail('请选择一种文件格式。');
      fmt = form;
      cut(v[0]);
      continue;
    }
    if (t.startsWith('角色')) {
      const label = rolesStarting(t.slice(2)).find((k) => t.slice(2).startsWith(k));
      if (!label) return fail('没有找到该角色。');
      roles.push(label);
      cut('角色' + label);
      continue;
    }
    if ((v = rolesStarting(t).find((k) => k.length >= 2 && t.startsWith(k)))) {
      roles.push(v);
      cut(v);
      continue;
    }
    if (
      (v = t.match(
        /^(共同参演|共同出演|参演作品|全部作品|参演|出演|合作过|同剧|合作|共同|演过|电视剧|剧集|影视剧|作品|片单|首播年份|首播|全部|所有|饰演|演员|题材|类型|格式|资料|老师|查找|搜索|筛选|素材|图片|年份|和|与|及|的|饰|过|里|中|:|~)/,
      ))
    ) {
      cut(v[0]);
      continue;
    }
    if ((v = t.match(/^(剧|季|集)/))) {
      level = v[0];
      cut(v[0]);
      continue;
    }
    if (
      (v = titlesStarting(t).find(
        ([title, n]) => t.startsWith(title) && (!given.length || given.includes(n.show)),
      ))
    ) {
      const possible = titlesStarting(t).filter(
        ([title, n]) => title === v[0] && (!given.length || given.includes(n.show)),
      );
      if (possible.length > 1) return fail('多集重名，请加上剧名或集号。');
      scope = v[1];
      given.push(scope.show);
      cut(v[0]);
      continue;
    }
    return fail(
      t.includes('导演')
        ? '请在「筛选」的更多作品条件中查找已采集的导演。'
        : '未识别「' + t.slice(0, 20) + '」。请核对词条，或点「添加检索条件」逐项选择。',
    );
  }
  if (!stars.length && g) return fail('请同时输入演员姓名。');
  for (const matches of ambiguous) {
    const specific = matches.filter((w) =>
      (!year || w.date?.startsWith(year)) &&
      ((sn == null && en == null) || !isMovie(w)) &&
      (!media.length || media.some((item) => item.refs.has(w.key))) &&
      (!collections.length || collections.some((item) => item.refs.has(w.key)))
    );
    given.push(...(specific.length ? specific : matches));
  }
  const actorNames = uniq(stars),
    restricted = given.length || actorNames.length || genres.length || roles.length || g;
  if (
    !(
      qualities.length ||
      editions.length ||
      complete ||
      restricted ||
      media.length ||
      collections.length ||
      width ||
      height ||
      year ||
      fmt ||
      sn !== null ||
      en !== null ||
      type !== '全部' ||
      level ||
      fileId
    )
  )
    return null;
  const actorAny = actorNames.length > 1 && !!relations.actorAny;
  const roleAny = roles.length > 1 && !!relations.roleAny;
  const pool = actorAny ? uniq(actorNames.flatMap(name => Array.from(actorWorks.get(name) || [])))
    : actorNames.length ? Array.from(actorWorks.get(actorNames[0]) || []) : works;
  // 角色与客串须落在同一条演职员记录上，不能借另一位演员的角色凑齐条件。
  const roleActors = actorAny && roles.length ? new Map() : null;
  function matchesCredits(w) {
    if (!roles.length && !g) return true;
    const cast = w.deep.filter(n => n.isNode).flatMap(n => g ? n.guests || [] : castOf(n));
    const candidates = actorNames.length ? cast.filter(a =>
      g && !actorAny ? nameMatches(a, actorNames[0]) : actorNames.some(name => nameMatches(a, name))
    ) : cast;
    if (!roles.length) return candidates.length > 0;
    const matches = (a, r) => qnorm(a.role) === r ||
      String(a.role || '').split(/[/（）]/).some(x => qnorm(x) === r);
    if (!roles[roleAny ? 'some' : 'every'](r => candidates.some(a => matches(a, r)))) return false;
    if (roleActors) roleActors.set(w.key, namesIn(candidates.filter(a => roles.some(r => matches(a, r)))));
    return true;
  }
  const found = !restricted ? [] : pool.filter(
    (w) =>
      (!given.length || given.includes(w)) &&
      (actorAny || actorNames.every((name) => hasActor(w, name))) &&
      (!genres.length || genres.some((x) => w.genres?.includes(x))) &&
      matchesCredits(w),
  );
  if (scope && given.some((w) => w !== scope.show)) return fail('剧名和单集编号不一致，请核对。');
  if (
    (scope && sn !== null && sn !== (scope.lv === 1 ? scope.num : scope.parent.num)) ||
    (scope?.lv === 2 && en != null && en !== scope.num)
  )
    return fail('集号、季号和编号不一致，请核对。');
  if (scope?.lv === 1 && en != null) sn = scope.num;
  if (sn !== null || en !== null) {
    const roots = uniq(given);
    const matches = roots
      .flatMap((w) => w.children.filter((s) => sn === null || s.num === sn))
      .flatMap((s) => (en === null ? [s] : s.children.filter((e) => e.num === en)));

    if (roots.length === 1 && matches.length === 1) scope = matches[0];
  }
  if (
    uniq(given).length === 1 &&
    !actorNames.length &&
    !scope &&
    !genres.length &&
    !roles.length &&
    sn == null &&
    en == null
  )
    scope = given[0];
  if (
    type === '全部' &&
    !qualities.length &&
    !editions.length &&
    !complete &&
    !width &&
    !height &&
    !fmt &&
    !fileId
  ) {
    if (level && sn == null && en == null && (!actorNames.length || level !== '剧') && !scope) type = level;
    else if (year && !scope && !actorNames.length && sn == null && en == null) type = '剧';
  }
  const ids =
    restricted && (!scope || actorNames.length || genres.length || roles.length)
      ? found.map((w) => w.key)
      : null;
  const roleText = (r) =>
    found
      .flatMap((w) => w.deep.filter((n) => n.isNode).flatMap(castOf))
      .find((a) => qnorm(a.role) === r)
      ?.role?.trim() || r;
  const subjects = uniq([...given.map((w) => w.key), ...genres, ...roles.map(roleText)]),
    labelParts = [...actorNames, ...subjects.map((v) => nodes[v]?.name || v)];
  const queryLabel = labelParts.join('、') + (g ? ' 客串' : '');
  const autoLevel = !!year && !level && type === '剧';
  const types = autoLevel && works.some(isMovie) ? ['剧', '电影'] : [];
  return {
    qualities: uniq(qualities),
    editions: uniq(editions),
    complete,
    actorAny,
    roleAny,
    roleActors,
    sameEpisode: !actorAny && sameEpisode && actorNames.length > 1,
    omitSeasonAt: scope && en != null && sn == null ? scope.key : '',
    autoLevel,
    types,
    fx: fxFromTerms([...media, ...collections]),
    ids,
    node: scope?.key || '',
    q: queryLabel,
    actorNames,
    year,
    type: types.length ? '全部' : type,
    width,
    op,
    height,
    hOp,
    fmt,
    zGroup: g,
    fileId,
    seasonNo: scope ? null : sn,
    episodeNo: scope ? null : en,
    subjects,
  };
}
// 视频、图片和各层资料共用检索条件，视频清单用示例 TOS 地址。
