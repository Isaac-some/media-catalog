'use strict';
function verBase(n, s = st) {
  if (!n) return null;
  if (n.lv) return n.lv === 2 ? n.parent : n;
  if (s.node?.lv && s.node.show === n) return s.node.lv === 2 ? s.node.parent : s.node;
  if (s.seasonNo != null) return n.children.find((a) => a.num === s.seasonNo) || null;
  return n;
}
function verEpisodes(n, s = st) {
  const root = verBase(n, s);
  if (!root) return [];
  return root.lv ? root.children : root.children.filter((k) => k.num > 0).flatMap((k) => k.children);
}
function verExpected(n) {
  if (st.node?.lv === 2 && st.node.show === n.show) return [st.node];
  return verEpisodes(n).filter(
    (e) => matchesPart(e, st) && fxMatch(e, st.fx) && (!actorMode() || st.inventory || scopeEligible(e)),
  );
}
function verFileOK(x, s) {
  return (
    (!s.qualities.length || s.qualities.includes(x.quality)) &&
    (!s.editions.length || s.editions.includes(x.edition)) &&
    (!s.fmt || x.fmt === s.fmt) &&
    (!s.formats.length || s.formats.includes(x.fmt)) &&
    fits(x.w, s.width, s.op) &&
    fits(x.h, s.height, s.hOp)
  );
}
function verCoverage(n, s = st) {
  const root = verBase(n, s),
    w = n.show,
    eps = verEpisodes(n, s),
    dict = verTotals[w.key] || {};
  const need = root?.lv ? dict[root.num] : tm(w).总集数;
  const known =
    !!need &&
    eps.length === need &&
    (!root?.lv
      ? Object.keys(dict).filter((k) => +k > 0).length === w.children.filter((k) => k.num > 0).length
      : true) &&
    (root?.lv ? [root] : w.children.filter((k) => k.num > 0)).every(
      (sea) =>
        dict[sea.num] === sea.children.length &&
        sea.children.every((e, i) => e.num === i + 1 || sea.num === 0),
    );
  const gaps = eps.filter((e) => !e.direct.some((x) => x.kind === '正片' && verFileOK(x, s)));
  return {
    root,
    need,
    known,
    total: eps.length,
    hits: eps.length - gaps.length,
    gaps,
    ok: known && !gaps.length,
  };
}
function verActive(s) {
  return s.complete || s.qualities.length || s.editions.length;
}
let verMemo = new Map();
function verPass(n, s) {
  const r = verBase(n.show, s);
  if (!r || (r.lv === 0 && n.lv === 2 && !n.parent.num)) return false;
  if (s !== st) return verCoverage(n.show, s).ok;
  if (!verMemo.has(r.key)) verMemo.set(r.key, verCoverage(n.show, s).ok);
  return verMemo.get(r.key);
}
function verCandidates(n) {
  const local = (x) => x.kind === '正片' && (!n || contains(n, x.node));
  return (kindFor(st) === '集' ? videosInScope() : shownHits).filter(local);
}
function verCoverageText(c) {
  const p = c.root?.lv ? '本季' : '全剧';
  return (
    p +
    '达标 ' +
    c.hits +
    ' / ' +
    (c.need || '未知') +
    ' 集' +
    (!c.known ? ' · 完整性待核' : c.gaps.length ? ' · 缺 ' + c.gaps.length + ' 集' : ' · 已齐')
  );
}
function verCard(n) {
  const files = verCandidates(n);
  if (!files.length) return '';
  const c = verCoverage(n);
  const msg =
    verActive(st) || kindFor(st) === '正片'
      ? verCoverageText(c)
      : uniq(files.map((x) => x.node)).length + ' 集正片 · ' + files.length + ' 份';
  return (
    '<div class="verCard"><span>' +
    esc(msg) +
    '</span>' +
    btn('verBatch:' + n.key, '选择正片版本', 'textBtn') +
    '</div>'
  );
}
function verLabel(s) {
  return s.node?.lv || s.seasonNo != null ? '仅看全季符合条件' : '仅看全剧符合条件';
}
function verBar(n) {
  const cand = verCandidates(n),
    scope = n || (!st.node && rosterList.length === 1 ? rosterList[0] : null);
  const visible = verActive(st) || kindFor(st) === '正片' || (cand.length && (!n || n.lv < 2));
  if (!visible || st.direct) return '';
  const buttons = btn(
    'verBatch:' + (n?.key || ''),
    ic('ListChecks', 15) + '批量选择正片版本',
    'filterBtn verPick',
    '',
    cand.length ? '' : 'disabled',
  );
  let content = '';
  if (scope && scope.lv !== 2) {
    const c = verCoverage(scope),
      manual = verActive(st) || kindFor(st) === '正片' || st.fmt;
    const message = manual
      ? verCoverageText(c)
      : '正片 ' + uniq(cand.map((x) => x.node)).length + ' 集 · ' + cand.length + ' 份';
    content =
      '<span class="verN">' +
      esc(message) +
      '</span>' +
      (manual && c.known && c.gaps.length ? btn('verGap:' + scope.key, '查看缺少的集', 'textBtn') : '');
  }
  const options = verValues('quality')
    .map((k) =>
      btn(
        'verQuality:' + k,
        k,
        'verOpt' + (st.qualities.includes(k) ? ' on' : ''),
        '',
        'aria-pressed="' + st.qualities.includes(k) + '"',
      ),
    )
    .join('');
  return (
    '<div class="verLine"><b>正片</b>' +
    options +
    btn(
      'verComplete',
      '<i>' + ic('Check', 13) + '</i>' + verLabel(st),
      'verOnly',
      '',
      'role="checkbox" aria-checked="' + st.complete + '"',
    ) +
    content +
    '<span class="sp"></span>' +
    buttons +
    '</div>'
  );
}
function verValues(field) {
  return uniq(
    clips
      .filter((c) => c.kind === '正片' && c.sampleSpec)
      .map((x) => x[field])
      .filter(Boolean),
  );
}
function verToggle(key, v) {
  save();
  st.raw = null;
  st.limit = 36;
  if (key === 'complete') st.complete = !st.complete;
  else if (key === 'sameEpisode') st.sameEpisode = !st.sameEpisode;
  else st.qualities = st.qualities.includes(v) ? st.qualities.filter((t) => t !== v) : [...st.qualities, v];
  if (verActive(st) && kindFor(st) === '集') {
    st.type = '全部';
    st.tab = '全部';
  }
  if (st.autoLevel && verActive(st)) {
    st.autoLevel = false;
    st.type = '全部';
  }
  render(main.scrollTop);
}
function verGap(n) {
  const c = verCoverage(n);
  openPanel(
    'pop verMissing',
    head('正片未达标的集') +
      '<div class="mBody"><b>' +
      esc(full(c.root)) +
      '</b><p>' +
      esc(verCoverageText(c)) +
      '</p><ul>' +
      vbGaps(c.gaps) +
      '</ul><p>按正片的清晰度、特殊格式、文件格式及尺寸核对。仅有其他版本、预告片或规格待核的集，均未计入达标集数。</p></div>',
  );
}
