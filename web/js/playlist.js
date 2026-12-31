'use strict';
// Only the sample catalog offers this guide. A query is executed by the
// same search() as the top bar, never by changing the current view in place.
(() => {
  if (localCatalog || document.getElementById('demoPlaylist')) return;
  const groups = [
    ['共同参演', [
      ['秦昊 林鹏', '查看两人都在演员名单里的电视剧。'],
      ['王宝强 刘昊然', '同名的电影和电视剧分开列出。'],
      ['古天乐 吴彦祖', '只保留两人都参与的电影。'],
      ['余文乐 曾志伟', '系列电影按各自的演员名单匹配。'],
    ]],
    ['片名与类型', [
      ['唐人街探案 电视剧', '进入 2020 年的剧版，查看季和集。'],
      ['唐人街探案 电影', '进入 2015 年的电影版，没有季、集。'],
      ['教父 马龙·白兰度 预览片段', '同时限定片名和演员，播放这部电影的片段。'],
      ['王宝强 刘昊然 电影 预览片段', '对照「共同参演」，排除剧版，只看电影片段。'],
      ['秦昊 林鹏 电视剧 预览片段', '在三部剧的结果中任选一条播放。'],
    ]],
    ['同集与客串', [
      ['张颂文 高叶', '先看两人都参演的作品，再用下一条对照。'],
      ['张颂文 高叶 同集', '只看同一集的名单里都有两人的记录。'],
      ['秦昊 林鹏 同集', '有共同作品，但没有两人同集的名单记录。'],
      ['张颂文 唐人街探案 电视剧 客串', '核对第 1 季第 5–8 集。其他集不自动带入。'],
    ]],
    ['素材与规格', [
      ['张颂文 海报', '查参演作品的海报，不能据此判断演员是否出镜。'],
      ['绝命毒师 第1季 第1集 剧照', '先看本集全部剧照，再用下一条筛选。'],
      ['绝命毒师 第1季 第1集 剧照 宽度≥1920', '只比较图片的宽度，单位为像素。'],
      ['狂飙 第1季 第5集 正片 4K', '这集有 4K 正片。对照下一条的清晰度。'],
      ['狂飙 第1季 第5集 正片 1080p', '本集没有 1080p，不能用 4K 替代。'],
    ]],
  ];
  const trigger = document.createElement('button');
  trigger.id = 'demoPlaylist';
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup','dialog');
  trigger.innerHTML = ic('Clapperboard',17) + '演示片单';
  $('.topRight').prepend(trigger);
  let active = 0;

  // Count a shared file once, but keep all matching owners. Never mutate st or
  // create a player to prepare the list. The local catalog is fixed per load.
  const summaries = new Map();
  function summary(q) {
    if (summaries.has(q)) return summaries.get(q);
    const plan = actorQuery(q);
    if (!plan || plan.error) return null;
    const view = asView(plan, q);
    const matches = scopeMatches(view.node, view);
    const owners = new Set(matches.flatMap(x => x.isNode
      ? [x.show] : activeUses(x, view).map(u => u.node.show)));
    const labels = [...owners].map(w => sameName.has(w.name)
      ? w.name + '（' + (isMovie(w) ? '电影' : '剧') + ' ' + w.date.slice(0,4) + '）' : w.name);
    const result = { labels, total:matches.length, terms:termsFor(view) };
    summaries.set(q, result);
    return result;
  }
  function item([q,note]) {
    const result = summary(q);
    const names = result?.labels || [];
    const count = result ? names.length + ' 部 · ' + nf(result.total) + ' 条命中' : '条件无法识别';
    const titles = names.length > 5
      ? '<details><summary>' + esc(names.slice(0,2).join('、')) + ' 等 ' + names.length + ' 部</summary>' +
        esc(names.slice(2).join('、')) + '</details>'
      : names.map(name => '<span>' + esc(name) + '</span>').join('、');
    const chips = q.split(' ').map(word => {
      // 保留片单中条件的顺序和简短片名，类别取自该行实际使用的检索条件。
      const term = result?.terms.find(t => t.text === word || (t.key === 'show' && nodes[t.identity]?.name === word));
      const kind = termKinds[term?.key] || '关键词';
      const prefix = term?.key === 'width' || term?.key === 'height' ? '' : '<small>' + esc(kind) + '：</small>';
      return '<div>' + prefix + '<span>' + esc(word) + '</span></div>';
    });
    return '<div class="demoCase"><div class="demoTerms">' +
      chips.join('') +
      '</div><div class="demoMatches"><strong>' + count + '</strong>' + titles +
      '</div><div class="demoNote">' + esc(note) + '</div>' +
      '<button type="button" data-demo-query="' + esc(q) + '" aria-label="检索 ' + esc(q) + '"' +
      (result ? '' : ' disabled') + '>检索' + ic('ArrowRight',15) + '</button></div>';
  }
  function showGroup() {
    const list = modal.querySelector('.demoList');
    list.innerHTML = groups[active][1].map(item).join('');
    list.scrollTop = 0;
    modal.querySelectorAll('[data-demo-group]').forEach((b,i) => b.setAttribute('aria-pressed',i === active));
  }
  trigger.onclick = () => {
    const preview = summary('预览片段');
    openPanel('demoDialog', head('演示片单') +
      '<div class="demoGuide"><span>选择一组条件，点「检索」查看结果。可从顶部的「演示片单」继续试下一组。</span>' +
      '<button type="button" data-demo-query="预览片段">' + ic('Film',16) +
      '全部预览片段' + (preview ? ' · ' + nf(preview.total) : '') + '</button></div>' +
      '<div class="demoGroups" role="group" aria-label="演示场景">' +
      groups.map(([name,items],i) => '<button type="button" data-demo-group="' + i + '">' +
        name + '<span>' + items.length + '</span></button>').join('') +
      '</div><div class="demoCase demoLabels"><span>检索条件</span><span>返回作品与数量</span>' +
      '<span>核对要点</span></div><div class="demoList" aria-live="polite"></div>' +
      '<div class="demoSteps">' + ic('Play',15) +
      '点「全部预览片段」，再点作品的播放按钮。只有播放时才加载对应视频。</div>');
    showGroup();
  };
  modal.addEventListener('click', event => {
    const b = event.target.closest('.demoDialog button');
    if (!b) return;
    if (b.hasAttribute('data-demo-group')) {
      active = Number(b.dataset.demoGroup);
      showGroup();
    } else if (b.dataset.demoQuery) {
      closePanel();
      search(b.dataset.demoQuery);
    }
  });
  if (new URLSearchParams(location.search).get('demo') === 'playlist') trigger.click();
})();
