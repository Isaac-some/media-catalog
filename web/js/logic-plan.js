'use strict';

// The editor numbers individual conditions, while the original query planner
// groups values of a field. Keep their order: the lead actor scopes episodes.
function defaultLogic(rows) {
  const groups = new Map();
  rows.forEach((row, index) => {
    const key = filterKey(row);
    const rule = relationRule(key);
    if (!groups.has(key)) groups.set(key, { op: rule.fixed || rule.configurable ? rule.mode : 'all', items: [] });
    const group = groups.get(key);
    if (rule.configurable && row.relation) group.op = row.relation;
    group.items.push(index + 1);
  });
  return logicGroup('all', [...groups.values()].map(g => logicGroup(g.op, g.items)));
}

// A native clause is one leaf or a union of leaves from one field.
// An intersection of such clauses can use vfPlan when every field has
// a single representable mode. Never silently coerce a custom AND to OR.
function logicClause(rows, item) {
  const indices = typeof item === 'number' ? [item] : item.op === 'any' ? item.items : [];
  if (!indices.length || !indices.every(Number.isInteger)) return null;
  const key = filterKey(rows[indices[0] - 1]);
  const rule = relationRule(key);
  if (indices.length > 1 && (!(rule.fixed || rule.configurable) ||
      indices.some(i => filterKey(rows[i - 1]) !== key))) return null;
  return { key, indices, mode: indices.length > 1 ? 'any' : 'all', configurable: rule.configurable };
}

function logicTerms(rows, tree) {
  if (tree == null) return [];
  const fields = new Map(), modes = new Map();
  for (const item of tree.op === 'all' ? tree.items : [tree]) {
    const clause = logicClause(rows, item);
    if (!clause) return null;
    const { key, indices, mode, configurable } = clause;
    if (fields.has(key) && (!configurable || mode !== 'all' || fields.get(key) !== 'all')) return null;
    fields.set(key, mode);
    for (const i of indices) modes.set(i, mode);
  }
  const terms = [...modes.keys()].sort((a,b) => a-b).map(i => {
    const row = rows[i - 1];
    return { ...row, relation: modes.get(i) };
  });
  return normalizedTerms(terms);
}

function logicPlan(rows, tree, extras = []) {
  const native = logicTerms(rows, tree);
  if (native) return vfPlan([...native, ...extras]);

  // A file can belong to multiple works or serve multiple purposes. Every
  // branch must test the very same (record, use) pair, before deduplication.
  function branch(terms) {
    const flags = extras.filter(flag => flag.key === 'complete'
      ? terms.some(t => t.key === 'quality' || t.key === 'edition' || (t.key === 'type' && t.text === '正片'))
      : terms.some(t => t.key === 'person'));
    const plan = vfPlan([...terms, ...flags]);
    if (!plan || plan.error) throw Error(plan?.error || '请核对条件组合。');
    // Avoid thrashing the single-entry matchesWork cache across OR branches.
    const ids = plan.ids && new Set(plan.ids);
    const view = asView({ ...plan, ids: null }, '');
    return (x, u) => {
      const n = u ? u.node : x;
      return (!ids || ids.has(n.show.key)) && contains(view.node, n) && eligible(x, u, view);
    };
  }

  const counts = {
    person: rows.filter(t => t.key === 'person').length,
    role: rows.filter(t => t.key === 'role').length,
  };
  // Carry unconditional credit constraints into each alternative. In
  // A AND (B OR poster), the A+B path still uses the first actor's episode
  // roster. Never multiply independent OR groups into a Cartesian product.
  function compile(node, credits = []) {
    const combined = logicGroup('all', [...credits, node]);
    const terms = logicTerms(rows, combined);
    if (terms) return branch(terms);
    if (node.op === 'any') {
      const tests = node.items.map(item => compile(item, credits));
      return (x,u) => tests.some(test => test(x,u));
    }
    const required = [], alternatives = [], tests = [], fields = new Set();
    for (const item of combined.items) {
      if (item.op) {
        // (演员甲 或 演员乙) 且 (角色 或 海报) 时，角色必须由甲或乙扮演。
        const part = logicClause(rows, item);
        if (part && counts[part.key] === part.indices.length) required.push(item);
        else alternatives.push(item);
        continue;
      }
      const field = filterKey(rows[item - 1]);
      if (fields.has(field) && !relationRule(field).configurable) {
        // 独立核对「海报 且 剧照」等原先只支持「或」的组合。
        tests.push(compile(item));
      } else {
        fields.add(field);
        required.push(item);
      }
    }
    const shared = alternatives.length ? required.filter(i => i.op || counts[rows[i-1].key]) : [];
    const common = required.filter(i => !shared.includes(i));
    if (common.length) tests.push(branch(logicTerms(rows, logicGroup('all', common))));
    for (const item of alternatives) tests.push(compile(item, shared));
    return (x,u) => tests.every(test => test(x,u));
  }
  // Two actor alternatives joined by AND must not turn a work-level
  // co-credit into a same-episode requirement. For each subtree track the
  // latest possible lead in a matching work, and the earliest lead whose
  // own records cover this use. Non-actor paths need no lead (Infinity).
  // This takes one traversal even for many independent pairs of actors.
  function creditPaths(node) {
    if (typeof node === 'number') {
      const term = rows[node-1], test = branch([term]);
      const yes = {latest:Infinity, first:Infinity}, no = {latest:0, first:Infinity};
      if (term.key !== 'person') return (x,u) => test(x,u) ? yes : no;
      const direct = {latest:node, first:node}, work = {latest:node, first:Infinity};
      return (x,u) => test(x,u) ? direct : hasActor((u ? u.node : x).show,term.text) ? work : no;
    }
    const children = node.items.map(creditPaths);
    const all = node.op === 'all';
    return (x,u) => {
      let latest = all ? Infinity : 0, first = Infinity;
      for (const child of children) {
        const state = child(x,u);
        if (all && state.latest === 0) return state;
        latest = all ? Math.min(latest,state.latest) : Math.max(latest,state.latest);
        first = Math.min(first,state.first);
      }
      // A later actor cannot stand in for an earlier required actor.
      return {latest, first:first <= latest ? first : Infinity};
    };
  }
  try {
    const plan = { ...clean(), ids: null };
    if (counts.person > 1 && !counts.role) {
      const evaluate = creditPaths(tree);
      plan.logicTest = (x,u) => {
        const {first,latest} = evaluate(x,u);
        return first <= latest;
      };
    } else plan.logicTest = compile(tree);
    return plan;
  } catch (e) {
    return { error: e.message };
  }
}
