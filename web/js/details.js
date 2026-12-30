'use strict';
const levelTitle = (n) => isMovie(n) ? '电影资料' : ['剧集资料', '本季资料', '单集资料'][n.lv];
function recordLink(n, text, style) {
  return btn('detail:' + n.key, esc(text), style, '查看' + full(n) + '的详细资料', 'aria-haspopup="dialog"');
}
function parentRecords(n) {
  return family(n.parent)
    .map((t) => recordLink(t, label(t), 'parentRecord'))
    .join(' / ');
}
function levelHeading(n, text) {
  return '<h1>' + recordLink(n, text, 'recordTitle') + '</h1>';
}
function levelIntro(n, text) {
  return text ? '<p>' + recordLink(n, text, 'readIntro') + '</p>' : '';
}
const tm = (n) => levelData[n.key]?.TMDB资料 || {};
const imdbOf = (n) => levelData[n.key]?.IMDb资料 || {};
const joinValues = (values) => (Array.isArray(values) ? values.filter(Boolean).join('、') : values);
const actorList = (n) => (n.lv === 1 ? tm(n).本季演员表 || [] : n.actors || []);
const crewBy = (n, job) => (tm(n).工作人员 || []).filter((p) => p.职务 === job);
const shortNames = (list, limit = 3) => {
  const names = uniq((list || []).map((p) => p.name || p.姓名).filter(Boolean));
  return names.slice(0, limit).join('、') + (names.length > limit ? ' 等' : '');
};
function rating(n) {
  const a = tm(n);
  if (!a.评分) return '';
  return (
    (Number.isInteger(a.评分) ? a.评分.toFixed(1) : a.评分) +
    ' 分' +
    (a.评分票数 ? ' · ' + nf(a.评分票数) + ' 票' : '')
  );
}
function seriesScope(n) {
  const m = tm(n),
    regular = n.children.filter((s) => s.num !== 0);
  const eps = regular.reduce((v, s) => v + s.children.length, 0),
    bonus = life(n) - eps;
  const source = [m.总季数 && m.总季数 + ' 季', m.总集数 && m.总集数 + ' 集'].filter(Boolean).join(' ');
  const local = regular.length + ' 季 ' + eps + ' 集' + (bonus ? '，另有 ' + bonus + ' 集特别篇' : '');
  return { source, local, same: source === local };
}
function overviewMeta(n) {
  if (isMovie(n)) return ['电影', n.date && n.date + ' 上映', n.min && n.min + ' 分钟', n.genres.join(' / ')];
  const a = tm(n);
  if (n.lv === 0) {
    const scope = seriesScope(n);
    return [
      n.date && n.date + ' 首播',
      n.genres.join(' / '),
      a.播出状态,
      scope.source && '全剧 ' + scope.source,
      !scope.same && '库内 ' + scope.local,
    ];
  }
  if (n.lv === 1)
    return [
      n.date && n.date + ' 首播',
      (n.num && verTotals[n.show.key]?.[n.num] === n.children.length ? '全季 ' : '已收录 ') +
        n.children.length +
        ' 集',
    ];
  return [n.date && n.date + ' 播出', n.min && n.min + ' 分钟', a.单集类型];
}
function hero(n) {
  const a = tm(n);
  const heading =
    n.lv === 2
      ? label(n)
      : n.lv === 1 &&
          n.name &&
          n.name !== n.show.name &&
          norm(n.name) !== norm(label(n)) &&
          !/^第\s*[一二三四五六七八九十\d]+\s*季$/.test(n.name)
        ? label(n) + ' · ' + n.name
        : label(n);
  const meta =
    (n.parent ? '<span>' + parentRecords(n) + '</span>' : '') +
    overviewMeta(n)
      .filter(Boolean)
      .map((v) => '<span>' + esc(v) + '</span>')
      .join('');
  const intro = n.desc || a.宣传语 || (n.lv === 0 && n.alt !== n.name && n.alt);
  const pick = check(n, true);
  const info = btn(
    'detail:' + n.key,
    ic('BookOpen', 16) + levelTitle(n),
    'heroInfo',
    '查看' + full(n) + '的完整资料',
  );
  return (
    '<div class="hero levelHero">' +
    artTile(n, 'hero') +
    '<div class="shading"></div><div class="heroText"><div class="headline">' +
    levelHeading(n, heading) +
    '</div><div class="meta">' +
    meta +
    '</div>' +
    levelIntro(n, intro) +
    '<div class="metaActions">' +
    (n.lv ? localWorkLink(n, 'heroInfo') : previewButton(n, 'heroInfo') || extraWorkLink(n,'heroInfo')) +
    onlineEntry(n) +
    info +
    pick +
    '</div></div></div>'
  );
}
function levelFacts(n) {
  const a = tm(n),
    lead = shortNames(crewBy(n, '导演'), 2),
    creator = shortNames(a.创作者),
    actors = shortNames(actorList(n)),
    writers = shortNames(crewBy(n, '编剧'), 2);
  const main = lead ? ['导演', lead] : creator ? ['创作者', creator] : ['编剧', writers];
  if (main[1] && main[1] === writers && main[0] !== '编剧') main[0] += ' / 编剧';
  const entries =
    n.lv === 2
      ? [
          ['单集类型', a.单集类型],
          main,
          ['客串', shortNames(n.guests, 2)],
          ['演员', actors],
          ['编剧', writers],
          ['IMDb 标题', imdbOf(n).标题],
        ]
      : [
          main,
          ['演员', actors],
          ['播出平台', joinValues(a.播出平台)],
          ['编剧', writers],
          ['出品地区', joinValues(a.出品地区)],
          ['原始语言', a.原始语言],
        ];
  const selected = [],
    labels = new Set();
  for (const [label, v] of entries) {
    if (!v || labels.has(label) || (label === '编剧' && main[1] === writers && main[0] !== '编剧')) continue;
    labels.add(label);
    selected.push([label, v]);
    if (selected.length === 3) break;
  }
  if (rating(n)) selected.push(['TMDB 评分', rating(n)]);
  else if (n.imdb) selected.push(['IMDb 编号', n.imdb]);
  if (selected.length < 2 && n.tmdb) selected.push(['TMDB 编号', n.tmdb]);
  if (!selected.length) return '';
  return btn(
    'detail:' + n.key,
    selected
      .map(
        ([k, v]) =>
          '<span class="factCell" title="' +
          esc(k + '  ' + v) +
          '"><span>' +
          esc(k) +
          '</span><b>' +
          esc(v) +
          '</b></span>',
      )
      .join('') +
      '<span class="sp"></span>' +
      ic('ChevronRight', 16),
    'levelFacts',
    '查看' + full(n) + '的详细资料',
  );
}
function textBlock(title, fields) {
  const show = fields.filter(([, v]) => v != null && v !== '' && (!Array.isArray(v) || v.length));
  if (!show.length) return '';
  let paired = false;
  const row = ([k, v], i) => {
    const value = typeof v === 'boolean' ? (v ? '是' : '否') : joinValues(v);
    const wide =
      !paired &&
      (i === show.length - 1 || String(value).length > 34 || String(joinValues(show[i + 1][1])).length > 34);
    paired = !wide && !paired;
    return (
      '<div' +
      (wide ? ' class="fullWidth"' : '') +
      '><dt>' +
      esc(k) +
      '</dt><dd>' +
      esc(value) +
      '</dd></div>'
    );
  };
  return (
    '<section class="fieldGroup">' +
    (title ? '<h3>' + esc(title) + '</h3>' : '') +
    '<dl class="fieldGrid">' +
    show.map(row).join('') +
    '</dl></section>'
  );
}
function staffInfo(n) {
  const a = tm(n),
    byJob = new Map();
  for (const p of [...(a.创作者 || []), ...(a.工作人员 || [])]) {
    const job = p.职务 || '创作者';
    if (!byJob.has(job)) byJob.set(job, new Set());
    byJob.get(job).add(p.姓名 + (p.原文姓名 ? '（' + p.原文姓名 + '）' : ''));
  }
  const first = ['创作者', '导演', '联合导演', '编剧', '原著', '制片人'];
  const jobs = uniq([...first, ...byJob.keys()]).filter((k) => byJob.has(k));
  return textBlock(
    '主创与工作人员',
    jobs.map((job) => [job, [...byJob.get(job)]]),
  );
}
function castInfo(title, cast, season = false) {
  if (!cast?.length) return '';
  const names = cast
    .map((v) => {
      const name = v.name || v.姓名,
        role = v.role || v.角色,
        alias = v.en || v.原文姓名;
      const help = [
        alias !== name ? alias : '',
        v.id || v.人物编号 ? (localCatalog ? '人物编号 ' : 'TMDB ') + (v.id || v.人物编号) : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const person = '<b>' + esc(name) + '</b>' + (role ? '<small>饰 ' + esc(role) + '</small>' : '');
      return season
        ? '<span class="castPerson" title="' + esc(help) + '">' + person + '</span>'
        : btn('actor:' + v.id, person, 'castPerson', name + (role ? ' 饰 ' + role : '') + ' · ' + help);
    })
    .join('');
  return (
    '<section class="castGroup"><h3>' +
    title +
    '<small>' +
    cast.length +
    ' 条</small></h3><div class="castGrid">' +
    names +
    '</div></section>'
  );
}
function recordInfo(n) {
  const a = tm(n),
    b = imdbOf(n),
    kind = isMovie(n) ? '电影' : ['整剧', '本季', '本集'][n.lv];
  let fields = [],
    more = [];
  if (n.lv === 0) {
    const scope = seriesScope(n);
    fields = isMovie(n) ? [
      ['片名', n.name], ['原名', n.alt], ['上映日期', n.date], ['时长', n.min && n.min + ' 分钟'],
      ['题材', n.genres], ['所属合集', n.collection?.name], ['合集编号', n.collection?.id],
    ] : [
      ['原剧名', n.alt],
      ['题材', n.genres],
      ['节目类型', a.节目类型],
      ['播出状态', a.播出状态],
      ['首播日期', n.date],
      ['最近播出', a.最近播出日期],
      ['全剧规模', scope.source],
      ['库内收录', scope.local],
      ['单集时长', a.单集时长分钟?.map((t) => t + ' 分钟')],
      ['播出平台', a.播出平台],
    ];
    more = [
      ['出品地区', a.出品地区],
      ['制作地区', a.制作地区],
      ['原始语言', a.原始语言],
      ['对白语言', a.对白语言],
      ['制作公司', a.制作公司],
      ['宣传语', a.宣传语],
      ['官方网站', a.官方网站],
      ['仍在制作', a.仍在制作],
      ['成人内容标记', a.成人内容标记],
      ['软色情内容标记', a.软色情内容标记],
    ];
  } else if (n.lv === 1) {
    fields = [
      ['季名称', n.name],
      ['季号', n.num === 0 ? '特别篇' : n.num],
      ['本季首播', n.date],
      ['库内收录', n.children.length + ' 集'],
      ['播出平台', a.播出平台],
    ];
  } else {
    fields = [
      ['集名', n.name],
      ['季集', label(n.parent) + ' · ' + levelName(n)],
      ['播出日期', n.date],
      ['单集类型', a.单集类型],
      ['本集时长', n.min ? n.min + ' 分钟' : ''],
    ];
  }
  fields.push(['TMDB 评分', rating(n)], ['TMDB 编号', n.tmdb], ['IMDb 编号', n.imdb], ['TMDB 热度', a.热度]);
  const intro = n.desc
    ? '<section class="fullSynopsis"><h3>' + kind + '简介' + (n.descLang === 'en-US' ? '（英文）' : '') + '</h3><p>' + esc(n.desc) + '</p></section>'
    : '';
  const imdb = textBlock('IMDb 条目信息', [
    ['标题', b.标题],
    ['条目类型', b.条目类型],
    ['年份', b.年份],
    ['相关人名', b.相关人名],
  ]);
  const ids = [
    ['资料编号', n.sourceId || n.key],
    ['父级资源编号', n.parent?.sourceId || n.parent?.key],
    ['季标识符', a.季标识符],
  ];
  return (
    textBlock('', fields) +
    intro +
    imdb +
    textBlock('制作与发行', more) +
    staffInfo(n) +
    (n.lv === 2 ? castInfo('单集客串名单', n.guests) : '') +
    castInfo(isMovie(n) ? '电影演员表' : ['剧演员表', '本季演员表', '集演员表'][n.lv], actorList(n), n.lv === 1) +
    textBlock('资料归属', ids)
  );
}
function details(n, focusCredits = false) {
  const fromList = modal.classList.contains('filmPop') && modal.open;
  if (fromList) filmScroll = $('#modal .mBody').scrollTop;
  const context = fromList ? btn('filmBack', ic('ArrowLeft', 14) + '返回片单', 'textBtn') : '';
  const watch = n.lv === 2 && (!actorMode() || st.inventory || scopeEligible(n)) ? epOptions(n) : '';
  const evidence = actorMode() ? creditInfo(n) : '';
  const credits = evidence
    ? '<section class="queryEvidence"><h3>本次检索依据</h3>' + evidence + '</section>'
    : '';
  const title = head(levelTitle(n) + ' · ' + full(n));
  const toolbar =
    '<div class="mFoot">' +
    previewButton(n, 'soft') +
    onlineEntry(n, 'soft') +
    btn('jump:' + n.key, '查看全部资源', 'soft') +
    (n.lv === 2 ? btn('epWhole:' + n.key, '选择整集…', 'soft') : check(n, true)) +
    '</div>';
  openPanel(
    'pop recordPanel',
    title +
      '<div class="mBody">' +
      context +
      watch +
      (focusCredits ? credits : '') +
      recordInfo(n) +
      (focusCredits ? '' : credits) +
      '</div>' +
      toolbar,
  );
  const body = modal.querySelector('.mBody');
  const sections = [...body.querySelectorAll(':scope > section')];
  if (sections.length < 3) return;
  const index = document.createElement('nav');
  index.className = 'recordIndex';
  index.setAttribute('aria-label', '资料目录');
  const names = {
    本次检索依据: '检索依据',
    主创与工作人员: '主创',
    'IMDb 条目信息': 'IMDb 条目',
    单集客串名单: '客串',
    本季演员表: '演员',
    集演员表: '演员',
    剧演员表: '演员',
    电影演员表: '演员',
    资料归属: '资料编号',
  };
  let jump = null;
  const entries = sections.map((section, i) => {
    const text = section.querySelector('h3')?.firstChild.textContent || '基本资料';
    const link = document.createElement('button');
    link.type = 'button';
    link.textContent = names[text] || text;
    link.onclick = () => {
      body.scrollTop =
        i === 0
          ? 0
          : body.scrollTop + section.getBoundingClientRect().top - body.getBoundingClientRect().top - 16;
      jump = { i, pos: body.scrollTop };
      markSection();
    };
    index.append(link);
    return link;
  });
  body.before(index);
  const markSection = () => {
    let active = 0;
    const top = body.getBoundingClientRect().top;
    sections.forEach((section, i) => {
      if (section.getBoundingClientRect().top <= top + 20) active = i;
    });
    if (body.scrollTop > 0 && body.scrollTop + body.clientHeight >= body.scrollHeight - 2)
      active = sections.length - 1;
    if (jump && jump.pos === body.scrollTop) active = jump.i;
    else jump = null;
    entries.forEach((b, i) => {
      b.classList.toggle('current', i === active);
      if (i === active) b.setAttribute('aria-current', 'location');
      else b.removeAttribute('aria-current');
    });
  };
  if (body.scrollHeight <= body.clientHeight) index.remove();
  else {
    body.addEventListener('scroll', markSection, { passive: true });
    markSection();
  }
}

// 搜索、筛选弹窗和“添加检索条件”共用同一组词条。仅根据本地已收录的名称与字段匹配。
// 仅索引样本中真实存在的字段。按人物编号区分同名者，按记录层级区分职务。
