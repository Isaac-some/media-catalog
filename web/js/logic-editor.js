'use strict';
// Keep visual groups tied to conditions when a field or value changes.
const logicExtra = t => ['guest','sameEpisode','complete'].includes(t.key);
const logicKey = t => {
  const key = filterKey(t);
  if (key === 'csv' || singleTerm.has(key) || numberKey(key)) return key;
  return key === 'genre' ? key+'|'+(fxCache.byKey.get(t.key)?.name || t.text) : termId(t);
};
const withoutMode = ({relation,...term}) => term;
const originalLogic = rows => defaultLogic(rows.map(withoutMode));

function reviseLogic(tree, oldIds, newIds) {
  const positions = new Map(newIds.map((id,i)=>[id,i+1]));
  const kept = mapVisual(tree,n=>positions.get(oldIds[n-1]));
  const before = new Set(oldIds);
  const added = newIds.flatMap((id,i)=>before.has(id) ? [] : [i+1]);
  return added.length ? visualGroup('all',[kept,...added]) : kept;
}

function planWithLogic(rows,tree,extras) {
  const simplified = remapLogic(tree, n=>n);
  const plan = logicPlan(rows,simplified,extras);
  if (plan && !plan.error) {
    const native = logicTerms(rows,simplified);
    const custom = !native || formatLogic(tree) !== formatLogic(defaultLogic(native));
    plan.logicDraft = {rows,tree,extras,custom};
  }
  return plan;
}

// A new keyword or a CSV column narrows the saved expression. Deleting a
// condition removes its leaf and contracts any now-redundant parentheses.
function editQueryPlan(terms) {
  if (!st.logicDraft?.custom) return vfPlan(terms);
  const rows = terms.filter(t=>!logicExtra(t)), saved = st.logicDraft;
  const tree = reviseLogic(saved.tree,saved.rows.map(logicKey),rows.map(logicKey));
  return planWithLogic(rows,tree,terms.filter(logicExtra));
}

function logicControls() {
  return '<section class="logicEditor" aria-labelledby="logicTitle" hidden>'+
    '<div class="logicTop"><b id="logicTitle">条件关系</b><span id="logicMode"></span>'+
    '<button type="button" id="logicReset">恢复默认</button>'+
    '<button type="button" id="logicGroup">调整分组</button></div>'+
    '<div id="logicEntry"></div><div id="logicChoices" hidden></div></section>';
}

function logicEditor(onChange) {
  const root = $('.logicEditor'), entry = $('#logicEntry'), choices = $('#logicChoices');
  const reset = $('#logicReset'), group = $('#logicGroup'), mode = $('#logicMode');
  let ids = [], previous = [], labels = [], defaults = null, tree = null;
  let first = true, auto = true, picks = null, markupCache = '';
  const joinName = op => op === 'all' ? '且' : '或';
  const describe = item => formatLogic(item, n => labels[n-1]);
  const read = () => remapLogic(tree, n=>n);
  function connector(left,right,op,path) {
    const name = describe(left)+' 与 '+describe(right)+' 的关系';
    return '<select data-logic-op="'+path.join('.')+'" aria-label="'+esc(name)+'" title="且 · 同时满足&#10;或 · 满足任一">'+
      ['all','any'].map(value=>'<option value="'+value+'"'+(value===op?' selected':'')+'>'+joinName(value)+'</option>').join('')+'</select>';
  }
  function markup(node, path=[]) {
    if (!node.op) return '<button type="button" class="logicTerm" data-num="'+node+'" title="定位到对应条件">'+esc(labels[node-1])+'</button>';
    const content = node.items.map((item,i)=>{
      const join = i ? connector(node.items[i-1],item,node.op,[...path,i-1]) : '';
      return join + markup(item,[...path,i]);
    }).join('');
    return path.length ? '<span class="logicBracket">(</span>'+content+'<span class="logicBracket">)</span>' : content;
  }
  function render() {
    root.hidden = ids.length < 2;
    if (root.hidden) {entry.replaceChildren();return;}
    mode.textContent = auto ? '默认' : '自定义';
    reset.hidden = auto;
    group.hidden = ids.length < 3;
    const html = markup(tree);
    if (markupCache !== html || !entry.children.length) {
      entry.innerHTML = html;
      markupCache = html;
    }
  }
  function label(row) {
    if (row.text != null) {
      const {kind,value} = termDisplay(row);
      return kind+'：'+value;
    }
    return (filterFields.get(row.key)?.label || termKinds[row.key])+'：待填写';
  }
  function updateLabels(terms) {
    const next = terms.map(label);
    if (labels.length === next.length && labels.every((s,i)=>s===next[i])) return;
    labels = next;
    render();
  }
  function set(next) {
    tree = next;
    auto = formatLogic(tree) === formatLogic(defaults);
    render();
  }
  function sync(lines) {
    const next = lines.map(line=>line.id);
    const rows = lines.map(line=>line.term || {key:line.key});
    const same = !first && ids.length===next.length && ids.every((id,i)=>
      id===next[i] && filterKey(previous[i])===lines[i].key);
    labels = rows.map(label);
    defaults = originalLogic(rows);
    if (first) {
      const stored = st.logicDraft;
      tree = stored ? reviseLogic(stored.tree,stored.rows.map(logicKey),rows.map(logicKey)) : defaultLogic(rows);
    } else if (!same) {
      // Native per-field choices keep their own modes. Arbitrary groups
      // follow the individual rows, even if a keyword becomes an actor.
      const simple = !auto && logicTerms(previous,read());
      if (auto) tree = defaults;
      else if (simple && formatLogic(tree) === formatLogic(defaultLogic(simple))) {
        const modes = new Map(simple.filter(t=>t.relation).map(t=>[filterKey(t),t.relation]));
        tree = defaultLogic(rows.map(t=>({...t, relation:modes.get(filterKey(t))})));
      } else tree = reviseLogic(tree,ids,next);
    }
    ids = next;
    previous = rows;
    first = false;
    set(tree);
  }

  function picking(on) {
    picks = on ? [] : null;
    entry.hidden = on;
    choices.hidden = !on;
    $('.logicTop').hidden = on;
    $('.filterBody').inert = on;
    $('#filters [data-act=vfReset]').disabled = on;
    $('#filters [type=submit]').disabled = on;
    if (!on) {choices.replaceChildren(); return;}
    choices.innerHTML = '<div class="logicTop"><b>选择要放进同一组的条件</b><button type="button" id="logicCancel">取消</button></div>'+
      '<div class="logicOptions">'+tree.items.map((item,i)=>
        '<div class="logicOption"><button type="button" data-pick="'+i+'" aria-pressed="false">'+
        '<i>'+ic('Check',13)+'</i>'+esc(describe(item))+'</button>'+
        (item.op ? '<button type="button" data-split="'+i+'" title="移除这层括号，沿用外层关系">拆开</button>' : '')+'</div>'
      ).join('')+'</div><div class="logicActions">'+
      '<button type="button" data-join="all" disabled>用「且」分组</button>'+
      '<button type="button" data-join="any" disabled>用「或」分组</button></div>';
    choices.querySelector('[data-pick]').focus();
  }
  function cancel() {
    if (!picks) return false;
    picking(false);
    group.focus();
    return true;
  }
  function change(next,idx=0) {
    if (picks) picking(false);
    set(next);
    onChange();
    entry.querySelectorAll('select')[idx]?.focus({preventScroll:true});
  }
  entry.onchange = ({target}) => {
    const path = target.dataset.logicOp.split('.').map(Number);
    change(changeJoin(tree,path,target.value),[...entry.querySelectorAll('select')].indexOf(target));
  };
  root.onclick = e => {
    const button = e.target.closest('button');
    if (!button) return;
    const {num,pick,split,join} = button.dataset;
    if (button === reset) change(defaults);
    if (button === group) picking(true);
    if (button.id === 'logicCancel') cancel();
    if (num) {
      const row = $('.filterLine[data-num="'+num+'"]');
      row.scrollIntoView({block:'nearest'});
      const control = row.querySelector('input:not([type=checkbox]),[data-values]') || row.querySelector('button');
      control?.focus({preventScroll:true});
    }
    if (pick != null) {
      picks = picks.includes(+pick) ? picks.filter(n=>n!==+pick) : [...picks,+pick];
      button.setAttribute('aria-pressed',String(picks.includes(+pick)));
      for (const b of choices.querySelectorAll('[data-join]')) b.disabled = picks.length < 2;
    }
    if (split != null) change(visualGroup(tree.op,tree.items.flatMap((item,i)=>i===+split ? item.items : [item])));
    if (join) change(groupPicked(tree,picks,join));
  };
  return {read,sync,updateLabels,cancel,visual:()=>tree,custom:()=>!auto,
    clear:()=>{cancel();defaults=null;tree=null;auto=true;}};
}
