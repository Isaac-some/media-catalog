'use strict';
const years = uniq(works.map((w) => w.date?.slice(0, 4)).filter(Boolean))
  .sort()
  .reverse();
let filmScroll = 0;
const actorMode = () => !!st.actorNames.length;
const personHit = (u, s = st) =>
  !!u?.personId &&
  u.kind === '人物照' &&
  s.zGroup !== 'guest' &&
  namesById.get(String(u.personId)) === s.actorNames[0];
const castOf = (n) => [...(n?.actors || []), ...(n?.guests || [])];
const distinctCast = (a) => Array.from(new Map(a.map((i) => [i.id || i.name, i])).values());
// 人物编号是身份依据。只为同名异人的候选生成带编号的显示名。
const duplicatePeople = new Map();
if (localCatalog)
  for (const n of DATA.nodes)
    for (const field of ['actors', 'guests']) {
      n[field] = (n[field] || []).filter((a) => a?.name || a?.en);
      for (const a of n[field]) if (!a.name) a.name = a.en;
    }
for (const node of DATA.nodes)
  for (const a of castOf(node)) {
    if (a.name && a.id) {
      if (!duplicatePeople.has(a.name)) duplicatePeople.set(a.name, new Set());
      duplicatePeople.get(a.name).add(String(a.id));
    }
  }
for (const node of DATA.nodes)
  for (const a of castOf(node)) {
    if (a.id && duplicatePeople.get(a.name)?.size > 1) {
      const original = a.name;
      a.name = original + '（编号 ' + a.id + '）';
      if (a.en === original) a.en = '';
    }
  }
const castCache = new Map(
  works.map((w) => [w, distinctCast(w.deep.filter((x) => x.isNode).flatMap(castOf))]),
);
const allCast = (w) => castCache.get(w) || [];
const fullCast = distinctCast(works.flatMap(allCast));
const actorId = (a) => String(a.id ?? a.name);
const namesById = new Map(fullCast.map((a) => [actorId(a), a.name]));
const peopleByName = new Map();
for (const a of fullCast) {
  const s = peopleByName.get(a.name) || new Set();
  s.add(actorId(a));
  peopleByName.set(a.name, s);
}
const nameMatches = (a, name) => a.name === name || namesById.get(actorId(a)) === name;
// 作品按名单反查，集级判断仍使用本集的记录，不从整剧推断。
const actorWorks = new Map();
const namesIn = (list) => new Set(list.flatMap((a) => [a.name, namesById.get(actorId(a))]).filter(Boolean));
for (const w of works) {
  for (const name of namesIn(allCast(w))) {
    if (!actorWorks.has(name)) actorWorks.set(name, new Set());
    actorWorks.get(name).add(w);
  }
}
const directNames = new WeakMap();
function hasDirect(n, name) {
  if (!directNames.has(n)) directNames.set(n, namesIn(castOf(n)));
  return directNames.get(n).has(name);
}
const hasActor = (w, name) => actorWorks.get(name)?.has(w) ?? false;
const isGuest = (n, name) => n.lv === 2 && (n.guests || []).some((a) => nameMatches(a, name));
const scopeEligible = (n, s = st) =>
  n?.lv === 2 &&
  !!s.actorNames.length &&
  (s.zGroup === 'guest' ? isGuest(n, s.actorNames[0]) : hasDirect(n, s.actorNames[0]));
const matchesHere = (n, s = st) =>
  n.lv === 0 ? s.zGroup !== 'guest' && hasDirect(n, s.actorNames[0]) : scopeEligible(n, s);
const matchedEps = (w, name = st.actorNames[0]) =>
  w.deep.filter(
    (n) =>
      n.isNode &&
      n.lv === 2 &&
      (st.zGroup === 'guest' && name === st.actorNames[0] ? isGuest(n, name) : hasDirect(n, name)),
  );
function actorSort(list) {
  if (localCatalog) return list;
  const priority = ['唐人街探案', '狂飙', '隐秘的角落', '奇迹'];
  const rank = (w) => priority.indexOf(w.name) + 1 || 99;
  return list.sort((a, b) => rank(a) - rank(b));
}
function seriesRanges(eps) {
  const out = [];
  for (const season of uniq(eps.map((n) => n.parent))) {
    const nos = uniq(eps.filter((e) => e.parent === season).map((e) => e.num)).sort((a, b) => a - b);
    let pieces = [];
    for (let i = 0; i < nos.length; i++) {
      let end = i;
      while (nos[end + 1] === nos[end] + 1) end++;
      pieces.push(nos[i] + (i < end ? '–' + nos[end] : ''));
      i = end;
    }
    out.push(label(season) + ' 第 ' + pieces.join('、') + ' 集');
  }
  return out.join('，');
}
function creditRows(w, name) {
  const ep = matchedEps(w, name),
    main = ep.filter(
      (n) =>
        (n.actors || []).some((a) => nameMatches(a, name)) &&
        (st.zGroup !== 'guest' || name !== st.actorNames[0]),
    ),
    guest = ep.filter((n) => isGuest(n, name));
  const rows = [];
  if (hasDirect(w, name) && (st.zGroup !== 'guest' || name !== st.actorNames[0]))
    rows.push([isMovie(w) ? '电影演员表' : '剧演员表', '', [w]]);
  if (main.length) rows.push(['集演员表', seriesRanges(main), main]);
  if (guest.length) rows.push(['单集客串名单', seriesRanges(guest), guest]);
  return rows;
}
function actorRole(w, name = st.actorNames[0]) {
  const people = [...castOf(w), ...matchedEps(w, name).flatMap(castOf)].filter((a) => nameMatches(a, name));
  const roles = uniq(people.map((a) => a.role).filter(Boolean));
  return name + (roles.length ? ' 饰 ' + roles.join(' / ') : '');
}
function epBadge(n) {
  if (!actorMode() || !scopeEligible(n)) return '';
  return (
    '<span class="evidenceBadge">' + (isGuest(n, st.actorNames[0]) ? '客串名单' : '集演员表') + '</span>'
  );
}
function localCredits(n, name) {
  if (!n.lv) return creditRows(n, name);
  return creditRows(n.show, name).flatMap(([kind, , items]) => {
    const hits = items.filter((x) => contains(n, x));
    return hits.length ? [[kind, n.lv === 1 ? seriesRanges(hits) : '', hits]] : [];
  });
}
function creditInfo(n) {
  const w = n.show;
  if (!actorMode() || !st.actorNames.every((name) => hasActor(w, name))) return '';
  let s = st.actorNames
    .map((name) => {
      let r = localCredits(n, name);
      if (!r.length) return '';
      return (
        '<div class="creditBox"><h3>' +
        esc(actorRole(w, name)) +
        '</h3>' +
        r
          .map(
            ([kind, num, rows]) =>
              '<p><b>' +
              kind +
              '</b>' +
              (num ? '　' + esc(num) : '') +
              '</p>' +
              (num ? rows.map((x) => btn('path:' + x.key, levelName(x), 'epJump', full(x))).join('') : ''),
          )
          .join('') +
        '</div>'
      );
    })
    .join('');
  if (!s) return '';
  return (
    s +
    '<p class="subtle">这里只列本库实际收到的名单记录，未列出的集不能据此判断。名单也无法说明画面里有哪些人。</p>'
  );
}
function scopeContext(n) {
  if (!actorMode()) return '';
  const names = st.actorNames,
    multi = names.length > 1;
  let evidence = '';
  if (n && !st.inventory) {
    const rows = localCredits(n, names[0]);
    const hits = st.sameEpisode
      ? n.deep.filter((e) => e.lv === 2 && names.every((a) => hasDirect(e, a)))
      : [];
    evidence = st.sameEpisode
      ? hits.length
        ? '同集名单 · ' + seriesRanges(hits)
        : '无同集名单记录'
      : rows
          .filter((r) => st.zGroup !== 'guest' || r[0].includes('客串'))
          .map(([kind, range]) => [kind, range].filter(Boolean).join(' · '))
          .join('　');
    if (!evidence) evidence = '本层暂无对应名单记录';
  }
  if (st.inventory) evidence = '已放宽演员范围，其他筛选条件仍生效';
  else if (multi && !st.sameEpisode)
    evidence += (evidence ? '　' : '') + '按' + names[0] + '的记录检索，其他演员只需在同一部作品中';
  else if (!n)
    evidence = st.sameEpisode
      ? '按同一集的名单匹配'
      : st.zGroup === 'guest'
        ? '按客串名单查找，包含参演作品的公共素材和客串集的素材'
        : (localCatalog ? '海报、背景图和标志' : '海报、背景图、标志和预览片段') +
          '按参演作品查找，正片和剧照只列有参演记录的集';
  return (
    '<div class="scopeContext' +
    (st.inventory ? ' expanded' : '') +
    '">' +
    ic('Users', 15) +
    '<span>' +
    (n && !st.inventory ? '<b>' + esc(names.join('、')) + '</b>　' : '') +
    esc(evidence) +
    '</span>' +
    (n ? btn('credits:' + n.key, '查看名单', 'textBtn') : '') +
    '<span class="sp"></span>' +
    (multi && !st.inventory ? btn('verSame', st.sameEpisode ? '切回同剧' : '仅看同集', 'textBtn') : '') +
    btn('inventory', st.inventory ? '恢复演员范围' : '放宽演员范围', 'textBtn') +
    '</div>'
  );
}
function suggestionsForActor() {
  const lead = st.actorNames[0],
    seed = actorQuery([lead, ...st.subjects].join('、') + (st.zGroup === 'guest' ? ' 客串' : ''));
  const plays = works.filter(
    (w) =>
      seed?.ids?.includes(w.key) &&
      fxWorkMatch(w, st.fx) &&
      (!st.year || w.date?.startsWith(st.year)) &&
      (st.zGroup !== 'guest' || matchedEps(w).length),
  );
  const co = new Map();
  for (const w of plays)
    for (const a of allCast(w)) {
      const name = namesById.get(actorId(a));
      if (name === lead || !name || peopleByName.get(name)?.size > 1) continue;
      if (!co.has(name)) co.set(name, { ...a, name, shows: [] });
      co.get(name).shows.push(w);
    }
  return [...co.values()].sort(
    (a, b) => b.shows.length - a.shows.length || a.name.localeCompare(b.name, 'zh-CN'),
  );
}
function changePair(p) {
  if (modal.open) closePanel();
  const names = st.actorNames.includes(p) ? st.actorNames.filter((n) => n !== p) : [st.actorNames[0], p];
  const r = actorQuery([...names, ...st.subjects].join('、') + (st.zGroup === 'guest' ? ' 客串' : ''));
  if (!r?.ids) return;
  save();
  Object.assign(st, {
    q: r.q,
    batch: new Set(),
    raw: null,
    query: 'shows=' + r.ids.join(','),
    actorNames: r.actorNames,
    sameEpisode: st.sameEpisode && r.actorNames.length > 1,
    zGroup: r.zGroup,
    limit: 36,
  });
  render();
}
function pageHeader(matched) {
  if (!localCatalog && onCatalogHome()) return '';
  if (localCatalog && !actorMode())
    return '<div class="pageTitle"><h1>影视资源</h1><span>' + works.length + ' 部剧</span></div>';
  if (!actorMode())
    return (
      '<div class="pageTitle"><h1>影视资源</h1><span>' +
      works.length +
      ' 部作品 · 库内样本</span><span class="sp"></span>' +
      btn('z:all', ic('Search', 15) + '搜索张颂文', 'textBtn') +
      '</div>'
    );
  const co = suggestionsForActor(),
    names = st.actorNames,
    lead = names[0];
  const priority = localCatalog ? [] : ['高叶', '李健', '王骁', '荣梓杉', '周一围'];
  const pins = uniq([...names.slice(1), ...priority, ...co.map((a) => a.name)])
    .map((v) => co.find((a) => a.name === v))
    .filter(Boolean)
    .slice(0, 5);
  const links = pins
    .map((a) =>
      btn(
        'zp:' + a.name,
        esc(a.name) + ' <b>' + a.shows.length + '</b>' + (names.includes(a.name) ? ic('X', 12) : ''),
        names.includes(a.name) ? 'coOn' : '',
        '与' + lead + '同剧',
      ),
    )
    .join('');
  const title = names.map(esc).join(' × ') + (st.zGroup === 'guest' ? ' · 单集客串名单' : '');
  const portrait = localCatalog
    ? DATA.files.find((f) => personHit(f))?.id
    : lead === '张颂文' && records.T0201?.person === '张颂文' && 'T0201';
  const face = portrait ? media(portrait, 'avatar') : '';
  return (
    '<div class="zTop">' +
    face +
    '<div><div class="person"><h1>' +
    title +
    '</h1><span>名单关联 ' +
    rosterList.length +
    ' 部作品</span></div><p>演员名单能说明参演关系，无法确认本人是否出现在某张图片或某段视频中。</p></div><span class="sp"></span>' +
    btn('filmography', ic('BookOpen', 16) + '本次片单', 'filterBtn') +
    '</div>' +
    (pins.length
      ? '<div class="zFilters"><div class="zRow"><span>同剧演员</span>' +
        links +
        (co.length > pins.length ? btn('castPicker', '更多演员' + ic('ChevronRight', 13), 'allCast') : '') +
        '</div></div>'
      : '')
  );
}
function castPicker() {
  const opts = suggestionsForActor();
  const rows = opts
    .map((p) =>
      btn(
        'zp:' + p.name,
        '<b>' + esc(p.name) + '</b><span>' + p.shows.length + ' 部</span>',
        'coPick',
        p.shows.map((w) => w.name).join('、'),
      ),
    )
    .join('');
  openPanel(
    'pop castPop',
    head('与' + st.actorNames[0] + '同剧的演员') +
      '<div class="castSearch"><input id="coQuery" placeholder="在同剧演员中查找" aria-label="在同剧演员中查找"><p>只匹配同一部剧，演员可能出现在不同集。</p></div><div class="mBody"><div class="castGrid">' +
      rows +
      '</div><p id="coNone" hidden>未收录这位演员</p></div>',
  );
  $('#coQuery').oninput = (e) => {
    let any = false;
    $$('.coPick').forEach((el, i) => {
      el.hidden = ![opts[i].name, opts[i].en].some((t) => norm(t).includes(norm(e.target.value)));
      if (!el.hidden) any = true;
    });
    $('#coNone').hidden = any;
  };
  $('#coQuery').focus();
}
function showCard(n) {
  const a = hitIn(n),
    eps = a.filter((x) => x.isNode && x.lv === 2),
    files = a.filter((x) => !x.isNode);
  const chip = (k) =>
    btn(
      'quick:' + n.key + ',' + k,
      k + ' <b>' + a.filter((x) => valid(x, n, k)).length + '</b>',
      'chip',
      n.name + ' · ' + k,
    );
  const image = n.back
    ? media(n.cover, 'screen')
    : media(n.poster, 'screen portraitBg') + media(n.poster, 'floatPoster');
  const title = btn(
    'go:' + n.key,
    image +
      '<span class="shade"></span><div class="over"><h2>' +
      esc(n.name) +
      '</h2><span>' +
      esc([isMovie(n) ? '电影' : '电视剧', n.date?.slice(0, 4), n.genres?.slice(0, 2).join(' / ')].filter(Boolean).join('　')) +
      '</span></div>',
    'cover',
    n.name,
  );
  let evidence = '',
    info = levelTitle(n);
  if (actorMode()) {
    const rows =
        st.sameEpisode && !st.inventory
          ? [
              [
                '同集名单',
                seriesRanges(n.deep.filter((e) => e.lv === 2 && st.actorNames.every((a) => hasDirect(e, a)))),
              ],
            ]
          : creditRows(n, st.actorNames[0]),
      rel = rows.map((r) => r[0]).join('、'),
      summary =
        rows
          .filter((r) => r[1])
          .map((r) => r[1])
          .join('，') || (isMovie(n) ? '' : '暂无单集名单记录'),
      recordLabel = [rel, summary].filter(Boolean).join(' · ');
    info = '查看名单';
    evidence =
      btn(
        'credits:' + n.key,
        '<strong>' + esc(actorRole(n)) + '</strong>' + ic('ChevronRight', 14),
        'relTitle',
        '查看' + n.name + '的名单',
      ) + btn('credits:' + n.key, esc(recordLabel), 'evidenceText', recordLabel);
  }
  const total = btn(
    'go:' + n.key,
    '<strong>' + nf(a.length) + '</strong> 条' + (st.inventory ? '库存' : '命中') + ic('ChevronRight', 15),
    'goShow',
  );
  const counts = eps.length ? eps.length + ' 集 · ' + files.length + ' 份素材' : files.length + ' 份素材';
  const pick = check(n, true);
  const lead = mainFilm(files) || trailer(files);
  const stock = [n.children.filter((s) => s.num).length + ' 季', life(n) + ' 集', n.files.length + ' 份素材'];
  if (!n.children.length) stock.splice(0, 2);
  return (
    '<article class="showCard actorCard">' +
    '<div class="seriesVisual">' +
    title +
    (files.some(workVideoId) ? previewButton(n, 'coverPlay') : lead ? overFilm(lead) : onlineEntry(n, 'coverPlay cardOnline')) +
    pick +
    '</div><div class="showBody">' +
    evidence +
    '<div class="between">' +
    total +
    '<span>' +
    counts +
    '</span></div><div class="chips">' +
    (lead ? ['正片', '预告片', '剧照', '海报'] : files.some(workVideoId) ? ['预览片段', '海报', '背景图', '剧照'] : ['剧照', '海报', '背景图', '人物照']).map(chip).join('') +
    '</div>' +
    verCard(n) +
    '<div class="qty"><div class="stockQty">' + (isMovie(n) ? '电影库存　' : '全剧库存　') +
    stock.join(' · ') +
    '</div><span class="sp"></span>' +
    btn((actorMode() ? 'credits:' : 'detail:') + n.key, info, 'textBtn') +
    '</div></div></article>'
  );
}
function filmList() {
  return actorSort(rosterList.slice());
}
function filmography(pos = 0) {
  const list = filmList(),
    rows = list
      .map(
        (w) =>
          '<div class="filmRow">' +
          btn(
            'path:' + w.key,
            media(w.poster, 'miniposter') +
              '<span><b>' +
              esc(w.name) +
              '</b><small>' +
              esc(w.date?.slice(0, 4)) +
              '</small></span>',
            'filmWork',
          ) +
          '<div><b>' +
          esc(actorRole(w)) +
          '</b></div><div class="filmScope">' +
          esc(
            creditRows(w, st.actorNames[0])
              .map((r) => r[0] + (r[1] ? ' · ' + r[1] : ''))
              .join('，'),
          ) +
          '</div>' +
          btn('credits:' + w.key, '查看名单' + ic('ChevronRight', 13), 'textBtn') +
          '</div>',
      )
      .join('');
  openPanel(
    'pop filmPop',
    head(st.actorNames.join(' × ') + ' · 库内片单') +
      '<div class="filmIntro"><div><b>名单关联 ' +
      list.length +
      ' 部</b><p>按演员名单列出关联剧目，素材命中数另算。未列出的集无法据此判断。</p></div>' +
      btn('filmCsv', ic('Download', 15) + '导出片单', 'primary', '', '' + (list.length ? '' : 'disabled')) +
      '</div><div class="mBody">' +
      rows +
      '</div>',
  );
  $('#modal .mBody').scrollTop = pos;
}
function filmCsv() {
  const rows = [
    ['作品名', '首播或上映年份', '演员', '记录来源', '季集', '饰演角色'],
    ...filmList().flatMap((w) =>
      st.actorNames.flatMap((name) =>
        creditRows(w, name).map(([type, scope, ns]) => [
          w.name,
          w.date?.slice(0, 4),
          name,
          type,
          scope,
          uniq(
            ns
              .flatMap((n) => (type === '单集客串名单' ? n.guests : n.actors))
              .filter((a) => a && nameMatches(a, name))
              .map((a) => a.role)
              .filter(Boolean),
          ).join('、'),
        ]),
      ),
    ),
  ];
  const quote = (v) =>
    '"' +
    String(v ?? '')
      .replace(/^(?=[=+@\-\t\r])/, "'")
      .replaceAll('"', '""') +
    '"';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob(['\ufeff' + rows.map((row) => row.map(quote).join(',')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
  );
  a.download = '库内演员名单记录.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function help() {
  const exportHelp =
    '<h3>勾选和导出</h3><p>没有勾选时，点「导出命中」可导出当前分类的全部命中，包含还没加载的结果。勾选后，点「导出已选」只导出当前范围内勾选的项目。重新搜索不会带入旧勾选，需要合并多次选择时可打开右上角的「累计清单」。</p>' +
    '<p>分层聚合中，勾选电影、剧、季、集只选中这一级下符合条件的项目。只看「集」时只导出集资料。需要某部剧的全部资料和文件时，在导出清单中对该剧点「扩大到全剧」，核对增加的集数和文件数后确认。点「恢复默认」可撤回这次扩大。</p>' +
    '<p>手动选择导出字段，悬停可核对中文名和英文原名。CSV 中每条资料单列一行，同一文件有多种用途或归属时分行列出。伴随 JSON 按编号共享父级资料。两份清单均不含原件。</p>';
  if (localCatalog)
    return openPanel(
      'pop',
      head('数据说明') +
        '<div class="mBody about"><h3>当前目录</h3><p>已载入 ' +
        works.length +
        ' 部剧。数量只统计本次提供的资料与文件。没有单集演员记录时，无法判断演员是否参演该集。</p>' +
        '<h3>组合检索</h3><p>输入剧名、演员或原件编号，点击候选词条继续添加条件，再点「搜索」。演员名单仅说明收录的参演信息，无法判断某张剧照中是否有本人。</p>' +
        exportHelp + '</div>',
    );
  openPanel(
    'pop',
    head('样本与统计说明') +
      '<div class="mBody about"><h3>关键词检索</h3><p>直接在顶部检索框输入关键词，点词条或按 Tab 添加。可连续选择，再点「搜索」或按回车。输入宽度、年份或集号也能加条件。点「清空重选」开始新检索。每次显示 10 个匹配词条，点「加载更多」继续看。已有条件时优先显示相关词条。点词条上的 × 只移除这一项。可选择多个素材类型、格式或清晰度。同一项符合其中一个即可，跨项要同时满足。选多部作品时一起查，其他条件需要同时满足。</p><p>例如先选张颂文，再加海报，就能查到参演作品的海报。直接组合输入和点击「海报」分类的结果一致。</p><h3>演员检索</h3><p>查找电影演员表、剧演员表、集演员表和单集客串名单里实际收录的人。参演作品的海报、背景图、标志、预览片段计入命中。仅在部分集有记录时，只带出这些集的正片和剧照。剧演员表有记录时，剧资料单独计一条。未列出某集不代表演员没有出演。</p><p>查两位演员时，先按第一位演员查找，再用第二位筛选同剧作品。同剧不代表同集，集名单不能用于判断谁出现在图片中。</p><h3>统计与归属</h3><p>「全部」含命中的资料、图片和视频，同一文件去重。点剧名、季名或集名可以查看对应资料，关闭后仍在原处。点开季，上方保留本季资料，下方直接列出符合条件的集。同一集的资料、正片和剧照放在一张集卡里，按资料条数和文件份数分别计数。点「集」只统计单集资料。只查剧照时，剧、季、集只表示归属，计数为 0。' +
      btn('wide', '试试宽度 ≥ 1920 的剧照', 'textBtn') +
      '</p><p>' +
      btn('multi', 'B0102', 'textBtn') +
      ' 同时用作背景图与剧照，只算一份原图，导出保留两项用途。</p><h3>样本来源</h3><p>公开演示含 ' +
      works.length +
      ' 部作品。其中 100 部作品各有 1 条「预览片段」模拟入库，可以检索、勾选并导出示例 TOS 地址。点播放时才连接哔哩哔哩。更多视频提供其他来源，不能重复选入清单。预览片段不计入正片。整剧规模来自 TMDB，库内数量只统计已收录的季和集。IMDb 仅显示已核对的编号和条目信息。演员名单来自样本内的 TMDB 数据。图片采用 TMDB 的海报、背景图、剧照和人物照等缩略图。缺少单集剧照时，标有「整剧封面」的图片仅供辨认剧目，不计入该集素材。库存只代表当前样本。</p><h3>正片版本</h3><p>《狂飙》第 1 集可切换 4K 和 1080p。《绝命毒师》第 1 季第 1 集可切换 4K 普通版和杜比视界。切换预览不改变勾选。批量选择时，统一指定版本会把同一种规格应用到范围内的集，缺失时不自动补选其他版本。整剧完整性按常规季核对，特别篇单独核对。</p><h3>视频演示</h3><p>在「全部」中点正片或预告片即可预览。单独点「集」，同一集的资料和可播放视频在同一张卡片中。《绝命毒师》的 5 季 62 集、9 集特别篇和《看不见影子的少年》的 16 集均可预览正片与预告片。《狂飙》有正片、预告片、宣传片、花絮和短视频，《唐人街探案》只有正片，《隐秘的角落》只有预告片。视频规格来自入库样例。没有样例规格的演示片不参与指定规格的匹配。正片、预告片等沿用 5 秒原创演示片。「预览片段」按来源平台的实际时长播放。视频导出时可选择示例 TOS 地址。地址仅用于展示文件路径，无法下载视频。</p>' +
      exportHelp +
      '<p lang="en">This product uses the TMDB API but is not endorsed or certified by TMDB.</p></div>',
  );
}

let lastWorkQuery, matchedWorkIds;
function matchesWork(w, s = st) {
  if (!s.query.startsWith('shows=')) return false;
  if (lastWorkQuery !== s.query) {
    lastWorkQuery = s.query;
    matchedWorkIds = new Set(s.query.slice(6).split(','));
  }
  return matchedWorkIds.has(w.key);
}
