// Existing demo scenarios encode structured conditions. Seed them via the
// same parser as deep links, never via the free-text box.
export const selectFilters = (page, text, append = false) =>
  page.evaluate(({ text, append }) => {
    searchTerms(mergeTerms(append ? termsFor(st) : [], typedTerms(text)));
  }, { text, append });

export const openFilters = page => page.locator('#main [data-act="filter"]').click();
export const applyFilters = page => page.locator('#filters button[type="submit"]').click();

export async function openLookup(page, field, text) {
  await openFilters(page);
  await page.locator('#preciseField').selectOption(field);
  await page.locator('#preciseInput').fill(text);
  return page.locator('#preciseOptions button[data-field="' + field + '"]');
}

export async function addType(page, type) {
  await openFilters(page);
  await page.locator('#filters input[name="type"][value="' + type + '"]').check();
  await applyFilters(page);
}
