'use strict';
// Keys are independent of row numbers. Numbers belong to the current view only.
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
  const kept = remapLogic(tree,n=>positions.get(oldIds[n-1]));
  const before = new Set(oldIds);
  return logicGroup('all',[kept, ...newIds.flatMap((id,i)=>before.has(id) ? [] : [i+1])]);
}

function planWithLogic(rows,tree,extras) {
  const plan = logicPlan(rows,tree,extras);
  if (plan && !plan.error) plan.logicDraft = {rows,tree,extras};
  return plan;
}

// A new keyword or a CSV column narrows the saved expression. Deleting a
// condition removes its leaf and contracts any now-redundant parentheses.
function editQueryPlan(terms) {
  if (!st.logicTest) return vfPlan(terms);
  const rows = terms.filter(t=>!logicExtra(t)), saved = st.logicDraft;
  const tree = reviseLogic(saved.tree,saved.rows.map(logicKey),rows.map(logicKey));
  return planWithLogic(rows,tree,terms.filter(logicExtra));
}

function logicControls() {
  return '<section class="logicEditor"><div class="logicTop"><label for="logicInput">条件关系</label>'+
    '<span id="logicMode"></span><button type="button" id="logicReset">恢复默认</button></div>'+
    '<div class="logicEntry"><input id="logicInput" type="text" aria-describedby="logicPreview logicHelp vfError" '+
    'spellcheck="false" placeholder="添加条件后自动生成，如 (1 或 2) 且 3">'+
    '<div class="logicTools">'+['且','或','(',')'].map(op=>'<button type="button" data-insert="'+op+'">'+op+'</button>').join('')+
    '</div></div><div id="logicPreview" aria-live="polite"></div><small id="logicHelp">点下方编号可插入条件，选中关系符可替换。先算括号，再算「且」，最后算「或」。</small></section>';
}

function logicEditor() {
  const input = $('#logicInput'), reset = $('#logicReset'), label = $('#logicMode');
  let ids = [], previous = [], defaults = null, auto = true, first = true;
  function read() {
    try {
      const tree = parseLogic(input.value,ids.length);
      input.removeAttribute('aria-invalid');
      return tree;
    } catch (err) {
      input.setAttribute('aria-invalid','true');
      throw err;
    }
  }
  function mode() {
    reset.disabled = auto;
    label.textContent = auto ? '默认' : '自定义';
  }
  function set(tree) {
    input.value = formatLogic(tree);
    auto = input.value === formatLogic(defaults);
    mode();
  }
  function sync(lines) {
    const next = lines.map(line=>line.id);
    const rows = lines.map(line=>line.term || {key:line.key});
    const same = !first && ids.length===next.length && ids.every((id,i)=>
      id===next[i] && filterKey(previous[i])===lines[i].key);
    if (same) return;
    const start = first;
    let tree;
    if (start) {
      const stored = st.logicDraft;
      tree = stored ? reviseLogic(stored.tree,stored.rows.map(logicKey),rows.map(logicKey)) : defaultLogic(rows);
    } else if (!auto) {
      try {
        const parsed = read(), simple = logicTerms(previous,parsed);
        if (simple) {
          // Keep intentional changes for existing groups. A new group of
          // titles or resource types still defaults to OR.
          const modes = new Map(simple.filter(t=>t.relation).map(t=>[filterKey(t),t.relation]));
          tree = defaultLogic(rows.map(t=>({...t,relation:modes.get(filterKey(t))})));
        } else tree = reviseLogic(parsed,ids,next);
      } catch { tree = undefined; } // Keep an unfinished expression visible for correction.
    }
    first = false;
    defaults = originalLogic(rows);
    ids = next;
    previous = rows;
    input.disabled = !ids.length;
    for (const el of document.querySelectorAll('.logicTools button')) el.disabled=input.disabled;
    if (!ids.length || (!start && auto)) set(defaults);
    else if (tree !== undefined) set(tree);
  }
  function edit() {
    auto = input.value.trim()===formatLogic(defaults);
    mode();
  }
  function insert(op) {
    let {selectionStart:a,selectionEnd:b} = input;
    const word = op==='且' || op==='或';
    if (word && a===b) {
      // A complete pair has only one operator. Longer formulas change
      // the operator at the caret and never guess between multiple ones.
      const pair = ids.length===2 && /^\s*([12])\s*[且或]\s*(?!\1)[12]\s*$/.test(input.value);
      const at = pair ? input.value.search(/[且或]/) :
        /[且或]/.test(input.value[a]) ? a : /[且或]/.test(input.value[a-1]) ? a-1 : -1;
      if (at>=0) {a=at; b=at+1;}
    }
    const text = word ? (a && !/\s/.test(input.value[a-1])?' ':'') + op +
      (/\s/.test(input.value[b] || '')?'':' ') : op;
    input.setRangeText(text,a,b,'end');
    input.focus();
    edit();
  }
  return {read,sync,edit,insert,custom:()=>!auto,reset:()=>set(defaults),clear:()=>{defaults=null;set(null);}};
}
