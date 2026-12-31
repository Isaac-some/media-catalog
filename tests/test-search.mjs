// Existing demo scenarios encode structured conditions. Seed them via the
// same parser as deep links, never via the free-text box.
export const selectFilters = (page, text, append = false) =>
  page.evaluate(({ text, append }) => {
    searchTerms(mergeTerms(append ? termsFor(st) : [], typedTerms(text)));
  }, { text, append });

export const openFilters = page => page.locator('#main .filterBtn[data-act="filter"]').click();
export const applyFilters = page => page.locator('#filters button[type="submit"]').click();

export const filterRow = (page, key) => page.locator('#filters .filterRow[data-key="' + key + '"]');

// Find the connector between the two tags, even if other fields precede
// them or the visual order differs from the underlying filter rows.
export function filterRelation(page, key) {
  const lines = page.locator('#filters .filterLine[data-key="' + key + '"][data-num]');
  const entry = page.locator('#filters #logicEntry');
  const connector = async () => {
    const ids = await lines.evaluateAll(rows => rows.map(row => row.dataset.num));
    if (ids.length === 1) return null;
    if (ids.length !== 2) throw Error(key + ' 需要一行或两行，实际有 ' + ids.length + ' 行');
    const tags = await entry.locator('.logicTerm[data-num]').evaluateAll(els => els.map(el => el.dataset.num));
    const [left, right] = ids.map(id => tags.indexOf(id)).sort((a, b) => a - b);
    if (left < 0 || right !== left + 1) throw Error(key + ' 的两个条件标签应相邻');
    return entry.locator('select[data-logic-op]').nth(left);
  };
  return {
    async current() {
      const op = await connector();
      return op ? op.inputValue() : null;
    },
    async set(value) {
      const op = await connector();
      if (!op) throw Error(key + ' 单个条件没有关系可选');
      await op.selectOption(value);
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
