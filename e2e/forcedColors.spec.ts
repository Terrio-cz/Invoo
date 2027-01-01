import type { Locator } from '@playwright/test';
import { editor, fillNewInvoice, saveSupplier } from './forms';
import { expect, test } from './test';

const style = (element: Locator, property: 'outlineStyle' | 'outlineWidth' | 'borderTopStyle' | 'borderTopWidth') =>
  element.evaluate((node, name) => getComputedStyle(node)[name], property);

test.use({ contextOptions: { forcedColors: 'active' } });

test('in forced colours the focused field keeps an outline and the controls keep an edge', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '100' }]);
  await editor.customerName(page).focus();
  expect(await style(editor.customerName(page), 'outlineStyle')).toBe('solid');
  expect(await style(editor.customerName(page), 'borderTopStyle')).toBe('solid');
  await editor.openDue(page);
  await editor.dueDate(page).focus();
  expect(await style(editor.dueDate(page), 'outlineStyle')).toBe('solid');
  for (const control of [
    editor.save(page),
    page.getByRole('button', { name: /^14 dní/ }),
    page.getByRole('button', { name: /změnit splatnost$/ }),
    editor.addItem(page),
  ]) {
    if (await control.isVisible()) expect(await style(control, 'borderTopStyle')).toBe('solid');
  }
  await expect(editor.save(page)).toBeVisible();
  // The chosen term is told apart by more than its colour.
  const chosen = await style(page.getByRole('button', { name: /^14 dní/ }), 'borderTopWidth');
  const other = await style(page.getByRole('button', { name: /^7 dní/ }), 'borderTopWidth');
  expect(chosen).not.toBe(other);
});
