'use strict';
const years = uniq(works.map((w) => w.date?.slice(0, 4)).filter(Boolean))
  .sort()
  .reverse();
let filmScroll = 0;
const actorMode = () => !!st.actorNames.length;
const actorUnion = (s = st) => s.actorAny === true && s.actorNames.length > 1;
const actorHeading = (s = st) => s.actorNames.join(actorUnion(s) ? ' 或 ' : ' 且 ');
// “且”由首位演员决定文件、单集范围；“或”逐人匹配，再按同一资源去重。
const inActorScope = (s, test) =>
  actorUnion(s) ? s.actorNames.some(test) : !!s.actorNames.length && test(s.actorNames[0]);
const personHit = (u, s = st) =>
  !!u?.personId &&
  u.kind === '人物照' &&
  s.zGroup !== 'guest' &&
  inActorScope(s, (name) => namesById.get(String(u.personId)) === name &&
    (!s.roleActors || s.roleActors.get(u.node?.show.key)?.has(name)));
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
const guestOnly = (name, s = st) =>
  s.zGroup === 'guest' && (actorUnion(s) || name === s.actorNames[0]);
const belowNames = new WeakMap();
function actorInBranch(n, name, s) {
  if (s.roleActors && s.actorNames.includes(name) && !s.roleActors.get(n.show.key)?.has(name)) return false;
  const guest = guestOnly(name, s);
  if (n.lv === 2) return guest ? isGuest(n, name) : hasDirect(n, name);
  if (!guest && n.lv === 0) return hasActor(n, name);
  // 同一部作品的公共素材会反复核对名单，按作品或季缓存子级演员身份。
  if (!belowNames.has(n)) {
    const episodes = n.deep.filter((x) => x.isNode && x.lv === 2);
    belowNames.set(n, {
      cast: namesIn(episodes.flatMap(castOf)),
      guests: namesIn(episodes.flatMap((x) => x.guests || [])),
    });
  }
  const index = belowNames.get(n);
  return (guest ? index.guests : index.cast).has(name);
}
const matchedActorNames = (n, s = st) =>
  n ? s.actorNames.filter((name) => actorInBranch(n, name, s)) : [];
const scopeEligible = (n, s = st) =>
  n?.lv === 2 && inActorScope(s, (name) => actorInBranch(n, name, s));
const matchesHere = (n, s = st) =>
  n.lv === 0
    ? s.zGroup !== 'guest' && inActorScope(s, (name) => hasDirect(n, name) &&
      (!s.roleActors || s.roleActors.get(n.key)?.has(name)))
    : scopeEligible(n, s);
const episodeActorEvidence = (n, s = st) =>
  n?.lv === 2
    ? matchedActorNames(n, s)
        .map((name) => name + ' · ' + (isGuest(n, name) ? '单集客串名单' : '集演员表'))
        .join('，')
    : '';
const matchedEps = (w, name = st.actorNames[0]) =>
  w.deep.filter((n) => n.isNode && n.lv === 2 && actorInBranch(n, name, st));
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
    main = guestOnly(name) ? [] : ep.filter((n) => n.actors.some((a) => nameMatches(a, name))),
    guest = ep.filter((n) => isGuest(n, name));
  const rows = [];
  if (hasDirect(w, name) && !guestOnly(name))
    rows.push([isMovie(w) ? '电影演员表' : '剧演员表', '', [w]]);
  if (main.length) rows.push(['集演员表', seriesRanges(main), main]);
  if (guest.length) rows.push(['单集客串名单', seriesRanges(guest), guest]);
  return rows;
}
function creditRoles(name, type, items) {
  return uniq(
    items
      .flatMap((n) => (type === '单集客串名单' ? n.guests : n.actors) || [])
      .filter((a) => nameMatches(a, name))
      .map((a) => a.role)
      .filter(Boolean),
  );
}
function actorRole(n, name = matchedActorNames(n)[0], rows = name ? localCredits(n, name) : []) {
  if (!rows.length) return '';
  const roles = uniq(rows.flatMap(([type, , ns]) => creditRoles(name, type, ns)));
  return name + (roles.length ? ' 饰 ' + roles.join(' / ') : '');
}
function epBadge(n) {
  if (!actorMode() || !scopeEligible(n)) return '';
  const names = actorUnion() ? matchedActorNames(n) : [st.actorNames[0]];
  const types = uniq(names.map((name) => isGuest(n, name) ? '客串名单' : '集演员表'));
  return '<span class="evidenceBadge">' + types.join('、') + '</span>';
}
function localCredits(n, name) {
  if (!n.lv) return creditRows(n, name);
  return creditRows(n.show, name).flatMap(([kind, , items]) => {
    const hits = items.filter((x) => contains(n, x));
    return hits.length ? [[kind, n.lv === 1 ? seriesRanges(hits) : '', hits]] : [];
  });
}
// 将姓名、角色与对应的名单范围绑定，避免把另一位演员的集号写到首位演员名下。
function actorEvidence(n, names = matchedActorNames(n)) {
  return names
    .map((name) => ({ name, rows: localCredits(n, name) }))
    .filter(({ rows }) => rows.length);
}
const creditText = (rows) =>
  rows.map(([kind, range]) => [kind, range].filter(Boolean).join(' · ')).join('，');
const actorEvidenceText = (entries) =>
  entries.map(({ name, rows }) => name + ' · ' + creditText(rows)).join('　');
function creditInfo(n) {
  if (!actorMode()) return '';
  if (!actorUnion() && !st.actorNames.every((name) => hasActor(n.show, name))) return '';
  const s = actorEvidence(n)
    .map(({ name, rows: r }) => {
      return (
        '<div class="creditBox"><h3>' +
        esc(actorRole(n, name, r)) +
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
    multi = names.length > 1,
    any = actorUnion(),
    same = !any && st.sameEpisode;
  let evidence = '';
  if (n && !st.inventory) {
    if (any) evidence = actorEvidenceText(actorEvidence(n));
    else if (same) {
      const hits = n.deep.filter((e) => scopeEligible(e) && names.every((a) => hasDirect(e, a)));
      evidence = hits.length ? '同集名单 · ' + seriesRanges(hits) : '无同集名单记录';
    } else evidence = creditText(localCredits(n, names[0]));
    if (!evidence) evidence = '本层暂无对应名单记录';
  }
  if (st.inventory) evidence = '已放宽演员范围，其他筛选条件仍生效';
  else if (any && !n)
    evidence = st.zGroup === 'guest'
      ? '任一位演员有客串记录即可。列出这些作品的公共素材和对应客串集的素材。'
      : '任一位演员参演即可。作品和文件分别去重，单集素材按各自的名单匹配。';
  else if (multi && !same && !any)
    evidence += (evidence ? '　' : '') + '按' + names[0] + '的记录检索，其他演员只需在同一部作品中';
  else if (!n)
    evidence = same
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
    (n && !st.inventory && !any ? '<b>' + esc(names.join('、')) + '</b>　' : '') +
    esc(evidence) +
    '</span>' +
    (n ? btn('credits:' + n.key, '查看名单', 'textBtn') : '') +
    '<span class="sp"></span>' +
    (multi && !any && !st.inventory ? btn('verSame', same ? '切回同剧' : '仅看同集', 'textBtn') : '') +
    btn('inventory', st.inventory ? '恢复演员范围' : '放宽演员范围', 'textBtn') +
    '</div>'
  );
}
// 先看作品，进入具体作品后才取它自己的演员名单；无需汇总所有合作演员。
function workCast() {
  const w = st.node;
  if (!actorMode() || w?.lv !== 0) return [];
  if (actorUnion()) {
    return allCast(w).filter((a) => actorInBranch(w, namesById.get(actorId(a)), st));
  }
  return allCast(w).filter(a => !nameMatches(a, st.actorNames[0]));
}
function castAction(a, compact) {
  const name = namesById.get(actorId(a));
  const active = st.actorNames.includes(name);
  return btn('zp:' + encodeURIComponent(name),
    (compact ? esc(name) : '<b>' + esc(name) + '</b>') + (active ? ic('X', 12) : ''),
    (compact ? '' : 'coPick ') + (active ? 'coOn' : ''),
    (active ? '移除' : '追加') + '演员条件「' + name + '」，在本作品内检索', 'aria-pressed="' + active + '"');
}
function relatedCast() {
  const cast = workCast();
  if (!cast.length) return '';
  const selected = new Set(st.actorNames);
  const top = cast.filter(a => selected.has(namesById.get(actorId(a))));
  const pins = uniq([...top, ...cast]).slice(0,5);
  const label = actorUnion()
    ? '本作品内匹配任一演员'
    : isMovie(st.node) ? '同片演员' : '同剧演员';
  return '<div class="zFilters"><div class="zRow"><span>' + label +
    '</span>' + pins.map(a => castAction(a,true)).join('') +
    (cast.length > pins.length ? btn('castPicker', '更多演员' + ic('ChevronRight', 13), 'allCast') : '') +
    '</div></div>';
}
function changePair(p) {
  if (modal.open) closePanel();
  const name = decodeURIComponent(p);
  if (!workCast().some(a => nameMatches(a, name))) return;
  const terms = baseTerms();
  const inferred = st.words.find(w => w.person === name || w.people?.includes(name))?.term;
  const next = st.actorNames.includes(name)
    ? terms.filter(t => t !== inferred && (t.key !== 'person' || t.text !== name))
    : [...terms, { key: 'person', text: name }];
  const plan = vfPlan(next);
  if (!plan || plan.error) return selToast(plan?.error || '请核对检索条件');
  search(termText(next), { ...plan, node: st.node.key }, st.sort);
}
function pageHeader(matched) {
  if (!localCatalog && onCatalogHome()) return '';
  if (!actorMode()) return localCatalog && onCatalogHome()
    ? '<div class="pageTitle"><h1>全部作品</h1><span>' + works.length + ' 部作品</span></div>'
    : '';
  const lead = st.actorNames[0];
  const title = esc(actorHeading()) + (st.zGroup === 'guest' ? ' · 单集客串名单' : '');
  const portrait = actorUnion() ? '' : localCatalog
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
    '</div>'
  );
}
function castPicker() {
  const opts = workCast();
  if (!opts.length) return;
  const hint = actorUnion()
    ? '在本作品内匹配任一位已选演员。' + (st.zGroup === 'guest' ? '只列有单集客串记录的演员。' : '')
    : '在本作品内追加演员。同剧演员不一定在同一集出现。';
  openPanel('pop castPop',
    head('《' + st.node.name + '》演员') +
    '<div class="castSearch"><input id="coQuery" placeholder="输入姓名筛选本作品演员" aria-label="查找本作品演员"><p>' + hint + '</p></div>' +
    '<div class="mBody"><div class="castGrid"></div><p id="coNone" hidden>本作品未收录这位演员</p></div>');
  const show = () => {
    const value = norm($('#coQuery').value);
    const matches = opts.filter(a => [a.name, a.en, namesById.get(actorId(a))].some(n => norm(n).includes(value)));
    $('.castGrid').innerHTML = matches.slice(0, 50).map(a => castAction(a, false)).join('');
    $('#coNone').textContent = matches.length ? '仅显示前 50 位，输入更多字可缩小范围' : '本作品未收录这位演员';
    $('#coNone').hidden = !!matches.length && matches.length <= 50;
  };
  $('#coQuery').oninput = show;
  show();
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
      excludedKind(k) ? 'disabled' : '',
    );
  const image = artTile(n, 'card');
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
    const entries = actorUnion() ? actorEvidence(n) : actorEvidence(n, [st.actorNames[0]]);
    const same = !actorUnion() && st.sameEpisode && !st.inventory;
    const roles = entries.map(({ name, rows }) => actorRole(n, name, rows)).join('、');
    const ranges = same
      ? seriesRanges(n.deep.filter((e) => scopeEligible(e) && st.actorNames.every((a) => hasDirect(e, a))))
      : '';
    const recordLabel = same
      ? ranges ? '同集名单 · ' + ranges : '无同集名单记录'
      : entries.length > 1 ? actorEvidenceText(entries) : creditText(entries[0]?.rows || []);
    info = '查看名单';
    if (roles) {
      evidence =
        btn(
          'credits:' + n.key,
          '<strong>' + esc(roles) + '</strong>' + ic('ChevronRight', 14),
          'relTitle',
          '查看' + n.name + '的名单',
        ) + btn('credits:' + n.key, esc(recordLabel), 'evidenceText', recordLabel);
    }
  }
  const total = btn(
    'go:' + n.key,
    (st.searched ? '<strong>' + nf(a.length) + '</strong> 条' + (st.inventory ? '库存' : '命中') : '查看资源') +
      ic('ChevronRight', 15),
    'goShow',
  );
  const counts = st.searched
    ? (eps.length ? eps.length + ' 集 · ' : '') + files.length + ' 份素材'
    : nf(a.length - files.length) + ' 条资料 · ' + nf(files.length) + ' 份素材';
  const pick = check(n, true);
  const lead = mainFilm(files) || trailer(files);
  const stock = n.children.length ? [n.children.filter((s) => s.num).length + ' 季', life(n) + ' 集'] : [];
  if (st.searched || kindFor(st) !== '全部') stock.push(n.files.length + ' 份素材');
  return (
    '<article class="showCard actorCard">' +
    '<div class="seriesVisual">' +
    title +
    (files.some(workVideoId) ? previewButton(n, 'coverPlay') : extraWorkLink(n, 'coverPlay') || (lead ? overFilm(lead) : onlineEntry(n, 'coverPlay cardOnline'))) +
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
    '<div class="qty"><div class="stockQty">' +
    (stock.length ? (isMovie(n) ? '电影库存　' : '全剧库存　') + stock.join(' · ') : '') +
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
      .map((w) => {
        const entries = actorEvidence(w);
        const roles = entries.map(({ name, rows }) => actorRole(w, name, rows)).join('、');
        const scope = entries.length > 1 ? actorEvidenceText(entries) : creditText(entries[0]?.rows || []);
        return (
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
          '<div><b>' + esc(roles) + '</b></div><div class="filmScope">' + esc(scope) + '</div>' +
          btn('credits:' + w.key, '查看名单' + ic('ChevronRight', 13), 'textBtn') +
          '</div>'
        );
      })
      .join('');
  openPanel(
    'pop filmPop',
    head(actorHeading() + (st.zGroup === 'guest' ? ' · 单集客串名单' : '') + ' · 库内片单') +
      '<div class="filmIntro"><div><b>名单关联 ' +
      list.length +
      ' 部</b><p>按演员名单列出关联作品，素材命中数另算。未列出的集无法据此判断。</p></div>' +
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
      actorEvidence(w).flatMap(({ name, rows: credits }) =>
        credits.map(([type, scope, ns]) => [
          w.name,
          w.date?.slice(0, 4),
          name,
          type,
          scope,
          creditRoles(name, type, ns).join('、'),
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
  const inputHelp = '<p>顶部搜索框按关键词模糊查找片名、原名、演员、角色和季集名称等。用顿号分隔多个词，按回车搜索。点候选只补全文字。</p>' +
    '<p>点「筛选」再点「添加条件」，可以搜索字段。演员、片名从候选中选，资源类型和格式可多选，年份和尺寸可填单边或闭区间。已有关键词可转为精准条件。核对预计命中数，点「应用筛选」更新结果。</p>' +
    '<p>每个条件单独编号。筛选顶部的「条件关系」按原规则自动填写，也可手动组合不同字段。1、2 为演员，3 为海报时，写 (1 或 2) 且 3 查任一人参演作品的海报。写 1 或 (2 且 3) 还会包含第一位演员的其他命中。</p>' +
    '<p>演员、角色、普通关键词默认用「且」。导演、编剧、题材、出品地区、对白语言、制作公司、播出平台默认用「或」。这些字段可以分别切换。</p>' +
    '<p>不同字段默认用「且」，多个片名、资源类型、清晰度和格式分别默认用「或」。点「恢复默认」保留条件并重算关系。CSV 所选列整体算一个条件，列内匹配任一值。</p>' +
    '<p>点「CSV 检索」选择文件和数据列。表头和字段名完全一致时自动匹配，否则请手动选择对应字段。每行一个值，只在指定字段内精确查找，匹配任一值即可。已有的其他条件仍然生效。</p>';
  const actorHelp =
    '<p>选多位演员时，「且」只保留共同参演的作品。按第一位演员的名单筛选单集和素材，选「仅看同集」可进一步要求本集名单包含所有人。</p>' +
    '<p>切到「或」后，任一位演员有记录就能命中，不提供「仅看同集」。再选「客串」时，分别核对每位演员的客串名单，作品和文件分别去重。</p>' +
    '<p>在作品内点击演员姓名可调整本作品的演员条件。同剧不代表同集，演员名单也不能证明谁出现在画面里。</p>';
  const exportHelp =
    '<h3>勾选和导出</h3><p>没有勾选时，浏览作品可点「导出全部」，搜索后可点「导出命中」。两者都包含当前范围内其他页的内容。勾选后，点「导出已选」只导出当前范围内勾选的项目。重新搜索不会带入旧勾选，需要合并多次选择时，在导出窗口内切换到「累计清单」。</p>' +
    '<p>分层聚合中，勾选电影、剧、季、集只选中这一级下符合条件的项目。只看「集」时只导出集资料。需要某部剧的全部资料和文件时，在导出清单中对该剧点「扩大到全剧」，核对增加的集数和文件数后确认。点「恢复默认」可撤回这次扩大。</p>' +
    '<p>手动选择导出字段，悬停可核对中文名和英文原名。CSV 中每条资料单列一行，同一文件有多种用途或归属时分行列出。伴随 JSON 按编号共享父级资料。两份清单均不含原件。</p>';
  if (localCatalog)
    return openPanel(
      'pop',
      head('数据说明') +
        '<div class="mBody about"><h3>当前目录</h3><p>已载入 ' +
        works.length +
        ' 部剧。数量只统计本次提供的资料与文件。没有单集演员记录时，无法判断演员是否参演该集。</p>' +
        '<h3>组合检索</h3>' + inputHelp + '<h3>演员检索</h3>' + actorHelp +
        exportHelp + '</div>',
    );
  openPanel(
    'pop',
    head('样本与统计说明') +
      '<div class="mBody about"><h3>关键词检索</h3>' + inputHelp + '<p>筛选中的候选每次显示 10 条，点「加载更多」继续查看。点条件上的 × 单独移除，点「清空重选」开始新检索。</p><p>例如在筛选里选演员张颂文和资源类型海报，就能查到他参演作品的海报。</p><h3>演员检索</h3><p>查找电影演员表、剧演员表、集演员表和单集客串名单里实际收录的人。参演作品的海报、背景图、标志、预览片段计入命中。仅在部分集有记录时，只带出这些集的正片和剧照。剧演员表有记录时，剧资料单独计一条。未列出某集不代表演员没有出演。</p>' + actorHelp + '<h3>统计与归属</h3><p>「全部」含命中的资料、图片和视频，同一文件去重。点剧名、季名或集名可以查看对应资料，关闭后仍在原处。点开季，上方保留本季资料，下方直接列出符合条件的集。同一集的资料、正片和剧照放在一张集卡里，按资料条数和文件份数分别计数。点「集」只统计单集资料。只查剧照时，剧、季、集只表示归属，计数为 0。' +
      btn('wide', '试试宽度 ≥ 1920 的剧照', 'textBtn') +
      '</p><p>' +
      btn('multi', 'B0102', 'textBtn') +
      ' 同时用作背景图与剧照，只算一份原图，导出保留两项用途。</p><h3>样本来源</h3><p>演示目录含 ' +
      works.length +
      ' 部作品。其中 100 部各有 1 条「预览片段」模拟入库，可以检索、勾选并导出示例 TOS 地址。' +
      (window.catalogPreviews ? '点击「预览片段」播放本地 8 秒实片。单集页的「作品实片」仅供核对所属作品，无法定位到某一集。' : '点击「预览片段」打开平台播放器，播放受原平台限制。') +
      '更多视频提供其他来源，不能重复选入清单。预览片段不计入正片。整剧规模来自 TMDB，库内数量只统计已收录的季和集。IMDb 仅显示已核对的编号和条目信息。演员名单来自样本内的 TMDB 数据。简介来自 TMDB，优先显示中文，缺少中文时使用英文。图片采用 TMDB 的海报、背景图、剧照和人物照等缩略图。缺少单集剧照时，会标明借用本季或整剧封面，不计入该集素材。库存只代表当前样本。</p><h3>正片版本</h3><p>《狂飙》第 1 集可切换 4K 和 1080p。《绝命毒师》第 1 季第 1 集可切换 4K 普通版和杜比视界。切换预览不改变勾选。批量选择时，统一指定版本会把同一种规格应用到范围内的集，缺失时不自动补选其他版本。整剧完整性按常规季核对，特别篇单独核对。</p><h3>视频演示</h3><p>在「全部」中点正片或预告片即可预览。单独点「集」，同一集的资料和可播放视频在同一张卡片中。《绝命毒师》的 5 季 62 集、9 集特别篇和《看不见影子的少年》的 16 集均可预览正片与预告片。《狂飙》有正片、预告片、宣传片、花絮和短视频，《唐人街探案》只有正片，《隐秘的角落》只有预告片。视频规格来自入库样例。没有样例规格的演示片不参与指定规格的匹配。' +
      (window.catalogPreviews ? '正片按钮播放本机作品片段，未对应具体集号。没有同作品片段时会标注借用来源。预告片等使用 5 秒演示片。' : '正片、预告片等使用 5 秒原创演示片。') +
      '「预览片段」单独列出，不会作为正片导出。视频导出时可选择示例 TOS 地址。地址仅用于展示文件路径，无法下载视频。</p>' +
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
