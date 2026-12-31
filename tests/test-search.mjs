// Existing demo scenarios encode structured conditions. Seed them via the
// same parser as deep links, never via the free-text box.
export const selectFilters = (page, text, append = false) =>
  page.evaluate(({ text, append }) => {
    searchTerms(mergeTerms(append ? termsFor(st) : [], typedTerms(text)));
  }, { text, append });

export const openFilters = page => page.locator('#main .filterBtn[data-act="filter"]').click();
export const applyFilters = page => page.locator('#filters button[type="submit"]').click();

export const filterRow = (page, key) => page.locator('#filters .filterRow[data-key="' + key + '"]');

// These scenarios exercise a single pair within an expression. Resolve its
// visible line numbers each time, since removing a value renumbers the rest.
export function filterRelation(page, key) {
  const lines = page.locator('#filters .filterLine[data-key="' + key + '"][data-num]');
  const input = page.locator('#filters #logicInput');
  const pair = async () => {
    const ids = await lines.evaluateAll(rows => rows.map(row => row.dataset.num));
    if (ids.length === 1) return null;
    if (ids.length !== 2) throw Error(key + ' 需要一行或两行，实际有 ' + ids.length + ' 行');
    const text = await input.inputValue();
    const [left, right] = ids;
    const match = text.match(new RegExp('\\b' + left + '\\s*(且|或|AND|OR)\\s*' + right + '\\b', 'i'));
    if (!match) throw Error('找不到 ' + key + ' 的组合关系，当前表达式为 ' + text);
    return { left, right, text, match };
  };
  return {
    async current() {
      const data = await pair();
      if (!data) return null;
      return /^(且|AND)$/i.test(data.match[1]) ? 'all' : 'any';
    },
    async set(value) {
      const { left, right, text, match } = await pair();
      const group = left + (value === 'all' ? ' 且 ' : ' 或 ') + right;
      const start = text.slice(0, match.index), end = text.slice(match.index + match[0].length);
      // Preserve the pair's scope if a different field is also present.
      const wrap = value === 'any' && (start || end) && !(start.endsWith('(') && end.startsWith(')'));
      await input.fill(start + (wrap ? '(' + group + ')' : group) + end);
    },
  };
}

export async function ensureField(page, key) {
  const row = filterRow(page, key);
  if (!await row.count()) {
    await page.locator('#addFilter').click();
    await page.locator('[data-add-field="' + key + '"]').click();
    await row.waitFor();
  }
  return row;
}

export async function lookup(page, key, text) {
  const row = await ensureField(page, key);
  await row.locator('input[data-lookup]').fill(text);
  // An identifier lookup resolves to its work or episode, not the numeric ID itself.
  const field = ['tmdb','imdb','work'].includes(key) ? '' : '[data-field="' + key + '"]';
  return page.locator('#preciseOptions button[data-index]' + field);
}

export async function openLookup(page, field, text) {
  await openFilters(page);
  return lookup(page, field, text);
}

export async function enumOptions(page, key) {
  const row = await ensureField(page, key);
  const options = page.locator('#filterOptions');
  if (!await options.isVisible()) await row.locator('[data-values]').click();
  await options.locator('[data-value]').first().waitFor();
  return options;
}

export async function toggleValue(page, key, value) {
  const options = await enumOptions(page, key);
  await options.locator('[data-value="' + value + '"]').click();
}

export async function addType(page, type) {
  await openFilters(page);
  await toggleValue(page, 'type', type);
  await applyFilters(page);
}
