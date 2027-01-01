import { editor, fillNewInvoice, saveSupplier } from './forms';
import { expect, test } from './test';

test.use({ contextOptions: { forcedColors: 'active' } });

test('in forced colours the focused field keeps an outline and the controls keep an edge', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page);
  await fillNewInvoice(page, [{ description: 'Vývoj', quantity: '1', price: '100' }]);

  await editor.customerName(page).focus();
  await expect(editor.customerName(page)).toHaveCSS('outline-style', 'solid');
  await expect(editor.customerName(page)).toHaveCSS('border-top-style', 'solid');
  await expect(editor.save(page)).toHaveCSS('border-top-style', 'solid');

  // "Přidat položku" stands under the trays of the items.
  await editor.openItem(page);
  await expect(editor.addItem(page)).toHaveCSS('border-top-style', 'solid');

  await editor.openDue(page);
  await editor.dueDate(page).focus();
  await expect(editor.dueDate(page)).toHaveCSS('outline-style', 'solid');
  await expect(page.getByRole('button', { name: /změnit splatnost$/ })).toHaveCSS('border-top-style', 'solid');
  // The chosen term is told apart by more than its colour.
  const chosen = page.getByRole('button', { name: /^14 dní/ });
  const other = page.getByRole('button', { name: /^7 dní/ });
  await expect(chosen).toHaveCSS('border-top-style', 'solid');
  await expect(chosen).toHaveCSS('border-top-width', '3px');
  await expect(other).toHaveCSS('border-top-width', '1px');
});
