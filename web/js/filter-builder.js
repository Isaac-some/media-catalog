'use strict';
// Each row represents one numbered condition. Terms are shared with search,
// selection and CSV. Only the dialog's private copy changes until Apply.
const filterSections = [
  ['作品与人物', [
    ['person','演员','User','演员姓名 主演 客串 同集'],
    ['show','片名','Clapperboard','剧名 作品名称 原名 电影 电视剧'],
    ['medium','作品类型','Tv','电视剧 电影'],
    ['genre','题材','Layers','分类 类型'],
    ['year','首播或上映年份','CalendarDays','时间 日期 年代'],
    ['role','角色','Users','角色名 人物'],
    ['director','导演','User'], ['writer','编剧','NotebookText'],
    ['season','季号','Album','第几季 特别篇'], ['episode','集号','ListVideo','第几集'],
    ['episodeTitle','集名','AlignLeft','单集标题'],
  ]],
  ['资源与规格', [
    ['type','资源类型','Images','素材 资源分类 图片 视频 剧照 海报 背景图 正片 花絮 预告片'],
    ['fmt','文件格式','FileText','格式 jpg jpeg png svg mp4 mkv'],
    ['width','宽度','Maximize2','像素 尺寸 分辨率'], ['height','高度','Maximize2','像素 尺寸 分辨率'],
    ['quality','清晰度','MonitorPlay','正片 画质 分辨率 4k 1080p 全剧 全季'],
    ['edition','正片版本','Film','特殊格式 普通版 杜比视界'],
  ]],
  ['更多作品信息', [
    ['area','出品地区','PanelsTopLeft','国家'], ['lang','原始语言','BookOpen','原声'],
    ['spoken','对白语言','BookOpen','配音'], ['status','播出状态','CirclePlay','连载'],
    ['network','播出平台','Tv'], ['company','制作公司','Library','出品'],
    ['collection','电影合集','LibraryBig'], ['rating','TMDB 作品评分','ListChecks','打分'],
    ['runtime','电影或单集时长','Clock','分钟 片长'], ['episodes','全剧总集数','ListVideo','集数'],
  ]],
  ['编号', [
    ['file','原件编号','FileSearch','文件编号 素材编号'], ['work','作品号','FileSearch','作品编号'],
    ['tmdb','TMDB 编号','Database','id'], ['imdb','IMDb 编号','Database','id'],
  ]],
];
const filterFields = new Map(filterSections.flatMap(([,fields]) => fields.map(([key,label,icon,aliases]) =>
  [key, {label, icon, search:qnorm([label, key, aliases, key === 'type' ? displayKinds.slice(1).join(' ') : ''].join(' '))}])));

const numberKey = k => Object.hasOwn(dimensions,k) || Object.hasOwn(fxRanges,k);
const isEnum = k => Object.hasOwn(fxEnums,k) || ['type','fmt','quality','edition'].includes(k);
function filterInputKind(key) {
  if (numberKey(key)) return '数值区间';
  if (key==='episodeTitle') return '定位单集';
  if (key==='work') return '定位作品';
  if (key==='tmdb' || key==='imdb') return '定位作品或单集';
  if (singleTerm.has(key)) return '单选';
  return isEnum(key) ? '勾选多项' : '搜索多选';
}

function filterKey(t) {
  if (t.key.startsWith('fx_')) return fxCache.byKey.get(t.key)?.field || t.key.slice(3);
  return t.key;
}

function filterNumber(key, term) {
  const dim = !!dimensions[key];
  const label = filterFields.get(key).label;
  const unit = ({width:'px',height:'px',runtime:'分钟',episodes:'集',rating:'分',year:'年'})[key];
  const single = dim && !term?.bounds && term?.text.match(/([><≥≤=])\s*(\d+)/);
  let [a,b] = single ? [single[2]] : term?.bounds || term?.fxValue || (term ? [parseInt(term.text),parseInt(term.text)] : []);
  let op = single ? single[1] : '区间';
  if (term?.comparison && !single && !dim) {
    if (a==null) { op='≤'; a=b; b=null; }
    else if (b==null) op='≥';
    else if (a===b) op='=';
  }
  const operators = dim ? ['区间','≥','>','=','≤','<'] : ['区间','≥','=','≤'];
  const field = (id, value, side) => '<input type="number" step="any" id="' + id + '" data-fx-range="' +
    key + '" aria-label="' + label + side + '" value="' + esc(value ?? '') + '" placeholder="' + side + '">';
  return '<select class="filterOp" id="' + (dimensions[key] || key+'Op') + '" aria-label="' + label +
    '比较方式">' + operators.map(v => '<option' + (op === v ? ' selected' : '') + '>' + esc(v) +
    '</option>').join('') + '</select><div class="filterNumber">' +
    field(key,a,'最小值') + '<span>至</span>' + field(key+'Max',b,'最大值') + '<small>' + unit + '</small></div>';
}

function vfPicker() {
  const start = barTerms();
  const isBase = t => ['keyword','csv'].includes(t.key);
  const fieldName = key => filterFields.get(key).label;
  const values = k => terms.filter(t => filterKey(t) === k);
  const has = k => terms.some(t => filterKey(t) === k);
  const extra = (key,text) => '<label class="filterExtra"><input type="checkbox" id="'+key+'" '+
    (has(key) ? 'checked' : '')+'>'+text+'</label>';
  const originalWords = start.filter(isBase);
  const opener = document.activeElement?.closest('[data-act=filter]') || $('#main [data-act=filter]');
  let terms = start.slice(), keys = [], conversions = [], preview, active, scope;
  const queries = new Map(), pending = new Set();
  let lines = [], sequence = 0, initial = true;
  const roleTitles = new Map(start.filter(t=>t.roleOwner).map(t=>[t.text,t.roleOwner]));
  const lifecycle = new AbortController();
  openPanel('vfPanel',
    '<form id="filters" autocomplete="off" novalidate><div class="filterHead">' +
    '<h2>条件筛选</h2>' +
    '<label class="filterSort">'+ic('ArrowUpDown',14)+'<select id="sort" aria-label="排序">' +
    ['默认顺序','宽度从大到小','宽度从小到大'].map(o => '<option'+(st.sort===o ? ' selected' : '')+'>'+o+'</option>').join('') +
    '</select></label>'+closeBtn()+'</div>'+logicControls()+'<div class="filterBody">'+
    '<div id="preciseKeywords"></div><div id="filterRows"></div>' +
    '<div class="filterAdd"><button type="button" id="addFilter" aria-haspopup="listbox">'+ic('Plus',16)+
    '添加条件</button><div id="filterQuick"></div></div></div>' +
    '<div class="filterFoot"><div id="vfError" role="alert"></div><span id="filterCount" aria-live="polite"></span>' +
    btn('vfReset', '重置', 'soft') + '<button type="submit" class="primary">应用筛选</button></div>' +
    '<div id="filterMenu" hidden></div></form>');
  const form = $('#filters'), rows = $('#filterRows'), menu = $('#filterMenu'), body = $('.filterBody');
  const count = $('#filterCount'), error = $('#vfError');
  const rowOf = key => [...rows.querySelectorAll('.filterRow[data-key="'+key+'"]')].at(-1);
  const editor = logicEditor(), expression = $('#logicInput');
  const lineOf = el => lines[Number(el.closest('.filterLine')?.dataset.num)-1];
  const listeners = {signal:lifecycle.signal};
  function locate() {
    const b = opener?.getBoundingClientRect();
    const x = b ? b.right - modal.offsetWidth : (innerWidth-modal.offsetWidth)/2;
    const y = b ? b.bottom+8 : 80;
    modal.style.setProperty('--panel-x', Math.max(8,Math.min(x, innerWidth-modal.offsetWidth-8))+'px');
    modal.style.setProperty('--panel-y', Math.max(12,Math.min(y,innerHeight-modal.offsetHeight-16))+'px');
    placeMenu();
  }
  const observer = new ResizeObserver(locate);
  observer.observe(modal);
  window.addEventListener('resize',locate,listeners);
  modal.addEventListener('close',() => {
    dismiss();
    observer.disconnect();
    clearTimeout(preview);
    lifecycle.abort();
  },{once:true});

  function clearField(key) {
    pending.delete(key);
    keys = keys.filter(k => k !== key);
    terms = terms.filter(t => filterKey(t) !== key);
    queries.delete(key);
    if (key === 'person') terms = terms.filter(t => !['guest','sameEpisode'].includes(t.key));
    if (key === 'show') roleTitles.clear();
    if (['quality','edition','type'].includes(key) && !has('quality') && !has('edition') &&
        !values('type').some(t=>t.text==='正片')) terms = terms.filter(t=>t.key!=='complete');
  }
  function reconcile() {
    for (const [name,id] of roleTitles) {
      if (values('role').some(t=>t.text===name)) continue;
      roleTitles.delete(name);
      if (![...roleTitles.values()].includes(id)) terms = terms.filter(t=>t.key!=='show' || t.identity!==id);
    }
    terms = normalizedTerms(terms);
    const people = values('person').filter(t => !t.unmatched);
    if (!people.length) terms = terms.filter(t => t.key !== 'guest');
    if (people.length < 2) terms = terms.filter(t => t.key !== 'sameEpisode');
    const plan = vfPlan(terms);
    scope = plan && !plan.error ? asView(plan,'') : clean();
    if (scope.node?.lv === 2 || scope.episodeNo != null) terms = terms.filter(t => t.key !== 'complete');
    keys = uniq([...keys,...terms.map(filterKey).filter(k => filterFields.has(k))]);
    if (has('complete') && !['type','quality','edition'].some(k=>keys.includes(k))) keys.push('quality');
  }
  function enumOptions(key) {
    if (Object.hasOwn(fxEnums,key)) return fxIndex().filter(t => t.field === key)
      .sort((a,b) => b.refs.size - a.refs.size || compareTerms(a.name,b.name));
    let list;
    if (key === 'type') list = displayKinds.slice(1);
    else if (key === 'fmt') list = uniq([...DATA.files,...clips].map(x => x.fmt?.toUpperCase()).filter(Boolean));
    else {
      const pool = scope.node ? scope.node.files : clips;
      list = uniq([...pool.filter(x => x.kind === '正片').map(x => x[key]),...values(key).map(t=>t.text)].filter(Boolean));
    }
    return list.map(text => ({key,text}));
  }
  function badges(list) {
    return list.map(t => {
      const meta = fxCache.byKey.get(t.key);
      const name = meta && !meta.staffId ? meta.name : t.text;
      return '<button type="button" class="filterTag" data-precise-remove="' + terms.indexOf(t) +
        '" data-field="'+esc(t.key)+'" aria-label="移除'+esc(name)+'" title="'+esc(name)+'"><span>'+esc(name)+'</span>'+ic('X',12)+'</button>';
    }).join('');
  }
  function baseHTML(t) {
    const csv = t.key==='csv';
    const actions = csv ? '' : preciseConversions(t).map(row => {
      const i = conversions.push({t,row})-1;
      const name = row.key === 'show' ? showTerm(nodes[row.identity]).text : row.text;
      return '<button type="button" data-precise-convert="'+i+'" data-field="'+esc(row.key)+
        '" class="preciseConvert">'+ic('ChevronRight',13)+'<span>转为'+esc(preciseFields[row.key])+'「'+esc(name)+'」</span></button>';
    }).join('');
    return '<div class="filterBase"><div class="filterSource">'+ic(csv?'FileText':'Search',16)+(csv?'CSV':'关键词')+
      '</div><span class="filterFixed">'+(csv?'同列任一':'模糊匹配')+'</span><div class="filterWords">'+badges([t])+actions+'</div></div>';
  }
  function actorExtras() {
    const people = values('person');
    if (!people.length) return '';
    let both = false;
    try {
      const combo = logicTerms(lines.map(l=>l.term || {key:l.key}),editor.read());
      both = people.length>1 && combo && !combo.some(t=>t.key==='person' && t.relation==='any');
    } catch { /* An incomplete expression is validated before preview and Apply. */ }
    if (!both && !expression.hasAttribute('aria-invalid')) terms = terms.filter(t=>t.key!=='sameEpisode');
    return extra('guest','仅看客串') + (both ? extra('sameEpisode','仅看同集') +
      '<small>'+(has('sameEpisode') ? '同一集的名单须包含所有所选演员。' :
      '先找共同参演的作品，单集按'+esc(people[0].text)+'的名单筛选。')+'</small>' : '');
  }
  function rowHTML(line) {
    const {key,term} = line;
    const {label,icon} = filterFields.get(key);
    const list = term ? [term] : [];
    const last = lines.findLast(l=>l.key===key)===line;
    const single = singleTerm.has(key);
    let value;
    if (!last) value = '<div class="filterValue">'+badges(list)+'</div>';
    else if (isEnum(key)) {
      value = '<div class="filterValue filterEnum">' + badges(list) +
        '<button type="button" data-values aria-label="选择'+label+'" aria-haspopup="listbox">'+
        (!list.length ? '<span>请选择'+label+'</span>' : '')+ic('ChevronDown',15)+'</button></div>';
    } else {
      const hint = list.length ? (single ? '替换' : '继续添加') : (key==='season'||key==='episode' ? '输入数字或选择' : '搜索'+label);
      value = '<div class="filterValue filterLookup">' + badges(list) +
        (list.length ? '' : ic('Search',15)) +
        '<input type="text" data-lookup role="combobox" maxlength="128" aria-label="查找'+label+'" placeholder="'+hint+
        '" value="'+esc(queries.get(key))+'" aria-expanded="false" aria-autocomplete="list"></div>';
    }
    const kind = filterInputKind(key);
    const hint = numberKey(key) ? '' : isEnum(key) ? '选项' : single ? '单选' : '搜索';
    const selector = '<button type="button" data-select-field aria-haspopup="listbox" aria-label="更换字段，当前为'+
      label+'" title="'+label+' · '+kind+'">'+ic(icon,16)+'<span>'+label+'</span>'+
      (hint ? '<small>'+hint+'</small>' : '')+ic('ChevronDown',14)+'</button>';
    let footer = '';
    if (last && key==='person' && has('person')) footer = actorExtras();
    const firstVersion = ['quality','edition','type'].find(k=>keys.includes(k) &&
      (k!=='type' || values(k).some(t=>t.text==='正片') || has('complete')));
    if (last && key === firstVersion && scope.node?.lv !== 2 && scope.episodeNo == null)
      footer = extra('complete',verLabel(scope));
    return '<div class="filterRow" data-key="'+key+'">'+selector+
      (numberKey(key) ? filterNumber(key,list[0]) : '<span class="filterFixed">'+(isEnum(key)?'等于':'精确匹配')+'</span>'+value) +
      '<button type="button" data-drop-row aria-label="删除'+label+'条件" title="删除条件">'+ic('X',17)+'</button>'+
      (footer ? '<div class="filterExtras"'+(key==='person'?' id="actorExtras"':'')+'>'+footer+'</div>' : '')+'</div>';
  }


  function syncNumber(select) {
    const [min,max] = select.nextElementSibling.querySelectorAll('input');
    const pair = select.value === '区间', was = select.dataset.previous;
    if (was==='区间' && !pair) {
      if (!min.value || (['<','≤'].includes(select.value) && max.value)) min.value = max.value;
      max.value='';
    } else if (pair && was && was!=='区间') {
      if (['<','≤','='].includes(was)) max.value=min.value;
      if (['<','≤'].includes(was)) min.value='';
    }
    select.dataset.previous = select.value;
    min.placeholder = pair ? '最小值' : '输入数值';
    max.previousElementSibling.hidden = max.hidden = max.disabled = !pair;
  }
  function currentTerms(focus, forLookup=false) {
    const result = terms.filter(t => !numberKey(filterKey(t)));
    for (const select of rows.querySelectorAll('.filterOp')) {
      const key = select.closest('.filterRow').dataset.key, op = select.value;
      const fields = [...select.nextElementSibling.querySelectorAll('input:enabled')];
      const pair = readBounds(fields, fxRanges[key] || [fieldName(key),1,null,true], focus);
      if (!pair) continue;
      const [n] = pair;
      if (dimensions[key]) result.push(dimensionTerm(key, op==='区间' ? pair : n, op));
      else {
        const bounds = op==='区间' ? pair : [op==='≤' ? null : n, op==='≥' ? null : n];
        result.push({...fxTerms({[key]:bounds})[0],comparison:op==='区间' ? undefined : op});
      }
    }
    if (forLookup) return {result};
    const entries = new Map(result.map(t=>[logicKey(t),t]));
    const parts = [], index = [];
    for (const line of lines) {
      let term = entries.get(line.term ? logicKey(line.term) : line.key);
      if (term?.key==='role') term = {...term,roleOwner:roleTitles.get(term.text)};
      index.push(term ? parts.push(term) : null);
    }
    const extras = result.filter(logicExtra);
    const parsed = editor.read();
    if (focus && index.includes(null) && editor.custom())
      throw Error('请补全第 '+(index.indexOf(null)+1)+' 条条件，或删除这一行。');
    const tree = remapLogic(parsed, n=>index[n-1]);
    if (logicTerms(parts, tree) && (has('quality') || has('edition') || has('complete')) &&
      values('type').some(t=>t.text!=='正片'))
      throw Error('指定正片版本时，请只选择正片或清除资源类型。');
    const plan = planWithLogic(parts,tree,extras);
    if (!plan || plan.error) throw Error(plan?.error || '请核对检索条件');
    return {result:[...parts,...extras],plan};
  }
  const previewText = $('#logicPreview');
  function refreshCount() {
    clearTimeout(preview);
    error.textContent = '';
    count.textContent = '';
    preview = setTimeout(() => {
      if (!form.isConnected) return;
      previewText.textContent = '';
      if ([...queries.values()].some(v => v.trim())) {
        count.textContent = '请从候选中选择';
        return;
      }
      try {
        const {plan} = currentTerms(false), view = asView(plan,'');
        const {tree, rows:conditions} = plan.logicDraft;
        if (conditions.length === lines.length) {
          previewText.textContent = formatLogic(tree, n => {
            const {kind,value} = termDisplay(conditions[n-1]);
            return kind + '：' + value;
          });
        }
        count.innerHTML = '预计命中 <strong>'+nf(scopeMatches(view.node,view).length)+'</strong> 条';
      } catch (e) { error.textContent = e.message; }
    }, 100);
  }
  // Preserve row identity when a value, row number or field changes. A newly
  // chosen value fills a pending row before another row is appended.
  function arrange() {
    const parts = terms.filter(t=>!logicExtra(t) && (isBase(t) || filterFields.has(filterKey(t))));
    const pool = new Map(parts.map(t=>[logicKey(t),t]));
    const next = [];
    function add(key,term,id=++sequence) {
      if (term) pool.delete(logicKey(term));
      next.push({key,term,id});
    }
    if (initial) {
      for (const t of st.logicDraft?.rows || []) {
        const term = pool.get(logicKey(t));
        if (term) add(filterKey(term),term);
      }
      initial = false;
    }
    for (const line of lines) {
      const t = line.term && pool.get(logicKey(line.term));
      if (t) add(line.key,t,line.id);
      else if (!line.term && keys.includes(line.key)) {
        const match = [...pool.values()].find(t=>filterKey(t)===line.key);
        if (match) pending.delete(line.key);
        if (match || pending.has(line.key) || !has(line.key)) add(line.key,match,line.id);
      }
    }
    for (const term of pool.values()) add(filterKey(term),term);
    for (const key of keys) {
      if (!next.some(l=>l.key===key) || (pending.has(key) && !next.some(l=>l.key===key && !l.term))) add(key);
    }
    lines = [...next.filter(l=>l.term && isBase(l.term)),...next.filter(l=>!l.term || !isBase(l.term))];
    editor.sync(lines);
  }
  function renderRows() {
    // Keep the actual inputs, including partly typed decimal numbers.
    const saved = [...rows.querySelectorAll('.filterOp')].map(el=>el.closest('.filterRow'));
    reconcile();
    arrange();
    conversions = [];
    const numbered = lines.map(({key,term},i)=>'<div class="filterLine" data-key="'+key+'" data-num="'+(i+1)+'">'+
      '<button type="button" class="filterNum" data-insert="'+(i+1)+'" title="将条件编号插入关系式">'+(i+1)+'</button>'+
      (term && isBase(term) ? baseHTML(term) : rowHTML(lines[i]))+'</div>');
    const first = lines.filter(l=>l.term && isBase(l.term)).length;
    $('#preciseKeywords').innerHTML = numbered.slice(0,first).join('');
    rows.innerHTML = numbered.slice(first).join('');
    for (const row of saved) rowOf(row.dataset.key)?.replaceWith(row);
    rows.querySelectorAll('.filterOp').forEach(syncNumber);
    const shortcuts = ['person','show','type','year'].filter(k => !keys.includes(k));
    $('#filterQuick').innerHTML = keys.length < 3 && shortcuts.length ? '<span>常用</span>' +
      shortcuts.map(k=>'<button type="button" data-shortcut="'+k+'">'+(k==='year'?'年份':fieldName(k))+'</button>').join('') : '';
    refreshCount();
    locate();
  }

  // Keep one active picker outside the scrolling list. It follows the row,
  // flips above the trigger when necessary, and never extends off screen.
  function placeMenu() {
    if (!active || !active.target.isConnected) return;
    const anchor = (active.target.closest('.filterValue') || active.target).getBoundingClientRect();
    const box = body.getBoundingClientRect();
    if (anchor.bottom < box.top || anchor.top > box.bottom) return dismiss();
    const below = innerHeight-anchor.bottom-14, above = anchor.top-14;
    // Value menus can otherwise cover Apply and Reset when a row is near the footer.
    const coversActions = active.kind!=='field' && box.bottom-anchor.bottom < 320;
    const up = (below < 256 && above > below) || (coversActions && above >= 154);
    menu.style.maxHeight = Math.max(100, up ? above : below)+'px';
    const avoid = up ? '.filterHead .close' : coversActions ? '[data-act=vfReset]' : '';
    const right = avoid ? form.querySelector(avoid).getBoundingClientRect().left-8 : innerWidth-8;
    const x = Math.min(anchor.left,right-menu.offsetWidth);
    const y = up ? anchor.top-menu.offsetHeight-6 : anchor.bottom+6;
    menu.style.left = Math.max(8,x)+'px';
    menu.style.top = Math.max(6,y)+'px';
  }
  body.onscroll = placeMenu;
  function dismiss() {
    if (!active) return;
    active.req?.abort();
    clearTimeout(active.timer);
    active.target.setAttribute('aria-expanded','false');
    active = null;
    menu.hidden = true;
    menu.replaceChildren();
  }
  function begin(kind,target,key) {
    dismiss();
    active = {kind,target,key,index:0};
    menu.className = kind+'Menu';
    menu.hidden = false;
    target.setAttribute('aria-expanded','true');
    return active;
  }
  function searchable(placeholder, id) {
    return '<label class="filterSearch">'+ic('Search',16)+'<input id="'+id+'" aria-label="'+placeholder+
      '" placeholder="'+placeholder+'" type="search"></label>';
  }
  const noItems = label => '<p class="filterEmpty">'+esc(label)+'</p>';
  function fields(target,key) {
    begin('field',target,key);
    menu.innerHTML = searchable('搜索字段','fieldSearch')+'<div id="fieldList" class="filterList"></div>';
    const query = $('#fieldSearch'), list = $('#fieldList');
    query.oninput = () => {
      const text = qnorm(query.value);
      list.innerHTML = filterSections.map(([group,items])=>{
        const buttons = items.filter(([k])=>filterFields.get(k).search.includes(text)).map(([k,label,icon])=>
          '<button type="button" data-add-field="'+k+'" aria-pressed="'+keys.includes(k)+'">'+ic(icon,16)+
          '<span>'+label+'</span><em>'+filterInputKind(k)+'</em>'+(keys.includes(k) ? ic('Check',15):'')+'</button>').join('');
        return buttons ? '<small>'+group+'</small>'+buttons : '';
      }).join('') || noItems('没有匹配的字段');
      active.index = 0;
      list.scrollTop = 0;
      placeMenu();
    };
    query.oninput();
    query.focus({preventScroll:true});
  }
  function removeLine(line) {
    const {key,term} = line;
    if (lines.filter(l=>l.key===key).length===1) return clearField(key);
    if (term) terms = withoutTerm(terms,terms.indexOf(term));
    else pending.delete(key);
    queries.delete(key);
    lines = lines.filter(l=>l!==line);
  }
  function chooseField(key,replace) {
    const old = replace && lineOf(active.target);
    dismiss();
    const repeat = !singleTerm.has(key) && !numberKey(key);
    if (old && replace!==key && (!keys.includes(key) || repeat && has(key) && !pending.has(key))) {
      const i = lines.indexOf(old);
      removeLine(old);
      lines = lines.filter(l=>l!==old);
      lines.splice(i,0,{id:old.id,key});
      keys=uniq([...keys,key]);
      pending.add(key);
    } else if (!keys.includes(key)) keys.push(key);
    else if (!old && repeat && has(key)) pending.add(key);
    renderRows();
    const row = rowOf(key);
    row.scrollIntoView({block:'nearest'});
    const target = row.querySelector('[data-values],input');
    target.focus({preventScroll:true});
    if (isEnum(key)) choices(key);
    else if (target.hasAttribute('data-lookup')) lookup(target);
  }
  function choices(key,query='',scroll=0) {
    const target = rowOf(key).querySelector('[data-values]');
    const state = begin('enum',target,key), options = enumOptions(key);
    if (key==='type') menu.classList.add('typeMenu');
    menu.innerHTML = (options.length>7 ? searchable('搜索'+fieldName(key),'optionSearch') : '') +
      '<div id="filterOptions" class="filterList"></div>';
    const input = $('#optionSearch'), list = $('#filterOptions');
    function populate() {
      const word = qnorm(input?.value);
      const group = t=>groups.includes(t.text) ? '资料' : vids.includes(t.text) ? '视频' : '图片';
      state.items = options.filter(t => qnorm(t.name || t.text).includes(word) || (key==='type' && group(t).includes(word)));
      if (key==='type') state.items.sort((a,b)=>group(a).localeCompare(group(b),'zh-CN'));
      const selected = new Set(values(key).map(termId));
      list.innerHTML = state.items.map((t,i)=>{
        const label = esc(t.name || t.text), on = selected.has(termId(t));
        const header = key==='type' && (!i || group(t)!==group(state.items[i-1])) ? '<small>'+group(t)+'</small>' : '';
        return header+'<button type="button" data-index="'+i+'" data-value="'+label+'" aria-pressed="'+on+'">'+
          '<i>'+ic('Check',13)+'</i><span>'+label+'</span></button>';
      }).join('') || noItems(!options.length ? '当前范围没有可用的'+fieldName(key) : '没有匹配的选项');
      state.index = 0;
      placeMenu();
    }
    if (input) {
      input.value = query;
      input.oninput = populate;
      input.focus({preventScroll:true});
    } else target.focus({preventScroll:true});
    populate();
    list.scrollTop = scroll;
  }
  function lookup(input) {
    const key = input.closest('.filterRow').dataset.key, word = input.value;
    const state = begin('lookup',input,key);
    if (!word.trim() && !['episode','season'].includes(key)) return dismiss();
    menu.innerHTML = '<div id="preciseOptions" class="filterList">'+noItems('查找中…')+'</div>';
    const list = $('#preciseOptions');
    state.items = [];
    placeMenu();
    state.more = async () => {
      state.req = new AbortController();
      const more = $('#preciseMore');
      if (more) more.disabled = true;
      try {
        const page = await preciseCandidates(key,word,currentTerms(false,true).result,state.offset || 0,state.req.signal);
        if (active !== state) return;
        const scroll = list.scrollTop;
        state.items.push(...page.items);
        state.offset = page.offset;
        list.innerHTML = state.items.map((row,i)=>
          '<button type="button" data-index="'+i+'" data-id="'+esc(row.identity)+'" data-field="'+esc(row.field||row.key)+
          '"><b>'+esc(row.text)+'</b><span>'+esc(row.detail)+'</span></button>').join('') +
          (page.hasMore ? '<button type="button" id="preciseMore">加载更多</button>' : '') ||
          noItems('没有匹配的'+fieldName(key));
        placeMenu();
        list.scrollTop = scroll;
      } catch(e) {
        if (active === state && !state.req.signal.aborted) list.innerHTML = noItems(e.message);
      }
    };
    state.timer = setTimeout(state.more, window.catalogApi ? 125 : 35);
  }

  function accept(row, key, keyword) {
    dismiss();
    const episode = row.key==='episodeTitle' ? row.node : null;
    const owner = episode?.show.key || (row.key==='role' && row.showKey) ||
      (row.key==='show' && ['work','imdb','tmdb'].includes(key) && row.identity);
    const titles = values('show');
    const implicit = new Set(roleTitles.values());
    const fixed = titles.filter(t=>!implicit.has(t.identity));
    // A related title may explain a role or episode, never broaden a manually selected work.
    const conflict = owner && fixed.length && !fixed.some(t=>t.identity===owner);
    const partConflict = episode && (values('season').some(t=>t.text!==seasonText(episode.parent.num)) ||
      values('episode').some(t=>t.text!=='第'+episode.num+'集'));
    if (conflict || partConflict) {
      clearTimeout(preview);
      count.textContent = '';
      error.textContent = conflict ? '该候选属于《'+nodes[owner].name+'》，请先调整片名。' : '集名与已选季号或集号不符，请先调整对应条件。';
      return;
    }
    queries.delete(key);
    if (keyword) {
      const source = lines.find(l=>l.term===keyword);
      if (source) {source.key=key;source.term=null;}
      terms = terms.filter(t=>t!==keyword);
    }
    if (row.key==='role' && !fixed.length && owner) roleTitles.set(row.text,owner);
    if (row.key==='show' || episode) {
      terms = terms.filter(t=>t.key!=='show' || !implicit.has(t.identity));
      roleTitles.clear();
    }
    terms = row.key==='role' && fixed.length ? mergeTerms(terms,[{key:'role',text:row.text}]) : chooseFor(terms,row);
    if (!has(key)) clearField(key);
    renderRows();
    const target = rowOf(key)?.querySelector('[data-lookup]');
    if (target) target.focus({preventScroll:true});
  }
  function toggleChoice(row) {
    const {key} = active;
    const on = terms.some(t=>termId(t)===termId(row));
    const scroll = $('#filterOptions').scrollTop, query = $('#optionSearch')?.value;
    dismiss();
    terms = on ? withoutTerm(terms,terms.findIndex(t=>termId(t)===termId(row))) :
      mergeTerms(terms,[{key:row.key,text:row.text,fxValue:row.fxValue}]);
    renderRows();
    choices(key,query,scroll);
  }
  form.onpointerdown = e => {
    if (active && !menu.contains(e.target) && !active.target.contains(e.target)) dismiss();
  };
  form.onfocusin = e => {
    if (active && !menu.contains(e.target) && e.target!==active.target) dismiss();
  };
  form.onclick = e => {
    const b = e.target.closest('button');
    if (!b) {
      if (e.target.matches('[data-lookup]')) lookup(e.target);
      else if (e.target.matches('.filterEnum')) choices(e.target.closest('.filterRow').dataset.key);
      return;
    }
    const key = b.closest('.filterRow')?.dataset.key, data = b.dataset;
    if (b.id==='logicReset' || 'insert' in data) {
      if (b.id==='logicReset') editor.reset();
      else editor.insert(data.insert);
      return editLogic();
    }
    if (b.id==='addFilter' || 'selectField' in data)
      return active?.target===b ? dismiss() : fields(b,key);
    if (data.addField) return chooseField(data.addField,active.key);
    if (data.shortcut) return chooseField(data.shortcut);
    if ('values' in data) return active?.target===b ? dismiss() : choices(key);
    if (b.id==='preciseMore') return active.more();
    if ('index' in data) {
      const row = active.items[+data.index];
      return active.kind==='enum' ? toggleChoice(row) : accept(row,active.key);
    }
    if ('preciseConvert' in data) {
      const {t,row} = conversions[data.preciseConvert];
      return accept(row,filterKey(row),t);
    }
    if (data.act==='vfReset') {
      terms = originalWords.slice();
      keys = [];
      lines = [];
      pending.clear();
      editor.clear();
      queries.clear();
      roleTitles.clear();
      $('#sort').selectedIndex = 0;
    } else if ('preciseRemove' in data) {
      const field = lineOf(b).key;
      terms = withoutTerm(terms,+data.preciseRemove);
      if (!has(field) && !pending.has(field)) {
        keys = keys.filter(k=>k!==field);
        queries.delete(field);
      }
    } else if ('dropRow' in data) removeLine(lineOf(b));
    else return;
    dismiss();
    renderRows();
  };
  function editLogic() {
    editor.edit();
    const extras = $('#actorExtras');
    if (extras) extras.innerHTML = actorExtras();
    refreshCount();
  }
  form.oninput = ({target}) => {
    if (target===expression) return editLogic();
    if (target.matches('[data-lookup]')) {
      queries.set(target.closest('.filterRow').dataset.key,target.value);
      lookup(target);
    } else if (!target.matches('input[type=number]')) return;
    refreshCount();
  };
  form.onchange = ({target}) => {
    if (target.matches('.filterOp')) {
      syncNumber(target);
      return refreshCount();
    }
    if (target.type==='checkbox') {
      const key = target.id;
      terms = terms.filter(t=>t.key!==key);
      if (target.checked) terms.push({key,text:({guest:'客串',sameEpisode:'同集',complete:verLabel(scope)})[key]});
    } else return;
    renderRows();
    $('#'+target.id)?.focus({preventScroll:true});
  };
  form.onkeydown = e => {
    if (e.isComposing) return;
    if (e.key==='Escape' && active) {
      e.preventDefault();
      const {kind,target,key} = active;
      if (kind==='lookup') {
        target.value = '';
        queries.delete(key);
        refreshCount();
      }
      dismiss();
      target.focus({preventScroll:true});
      return;
    }
    if (!active || !['ArrowUp','ArrowDown','Enter'].includes(e.key)) return;
    if (e.key==='Enter' && e.target.closest('.filterList button')) return;
    e.preventDefault();
    const items = [...menu.querySelectorAll('[data-add-field],[data-index]')];
    if (e.key==='Enter') return items[active.index]?.click();
    active.index = Math.max(0, Math.min(items.length-1,active.index+(e.key==='ArrowDown'?1:-1)));
    items.forEach((button,i)=>button.classList.toggle('active',i===active.index));
    items[active.index]?.scrollIntoView({block:'nearest'});
  };
  form.onsubmit = e => {
    e.preventDefault();
    clearTimeout(preview);
    dismiss();
    count.textContent = '';
    try {
      for (const [key,text] of queries) if (text.trim()) {
        const input = rowOf(key).querySelector('[data-lookup]');
        input.focus();
        lookup(input);
        throw Error('请从候选中选择'+fieldName(key)+'，或清空输入。');
      }
      const {result,plan} = currentTerms(true);
      const order = $('#sort').value;
      closePanel();
      search(termText(result),plan,order);
    } catch (err) { previewText.textContent = ''; error.textContent = err.message; }
  };
  fxIndex();
  terms = terms.map(t=>{
    if (t.key!=='genre' || t.unmatched) return t;
    const row = fxCache.list.find(r=>r.field==='genre' && r.name===t.text);
    return row ? {key:row.key,text:row.text,fxValue:row.key,relation:t.relation} : t;
  });
  renderRows();
}
