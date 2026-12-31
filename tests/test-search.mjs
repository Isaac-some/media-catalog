// Existing demo scenarios encode structured conditions. Seed them via the
// same parser as deep links, never via the free-text box.
export const selectFilters = (page, text, append = false) =>
  page.evaluate(({ text, append }) => {
    searchTerms(mergeTerms(append ? termsFor(st) : [], typedTerms(text)));
  }, { text, append });

export const openFilters = page => page.locator('#main [data-act="filter"]').click();
export const applyFilters = page => page.locator('#filters button[type="submit"]').click();

export const filterRow = (page, key) => page.locator('#filters .filterRow[data-key="' + key + '"]');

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
