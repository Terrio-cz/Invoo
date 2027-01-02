import { editor, fillNewInvoice, saveSupplier } from './forms';
import { emptyAppData } from '../src/storage/appData';
import { DATA_KEY } from '../src/storage/appDataStorage';
import { fixtureInvoice, fixtureItem, fixtureProfile } from '../src/test/invoiceFixture';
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

test('in forced colours the charts keep their bars and tell paid, waiting and late apart', async ({ page }) => {
  const data = {
    ...emptyAppData(),
    supplier: fixtureProfile(),
    invoices: [
      fixtureInvoice({ id: '1', number: '1', paid: true, paidAt: '2026-09-02' }),
      fixtureInvoice({ id: '2', number: '2', issueDate: '2026-08-01', dueDate: '2026-08-15' }),
      fixtureInvoice({ id: '3', number: '3', issueDate: '2026-09-02', dueDate: '2026-09-16' }),
    ],
  };
  await page.goto('./');
  await page.evaluate(([key, stored]) => localStorage.setItem(key, stored), [DATA_KEY, JSON.stringify(data)] as const);
  await page.goto('./#faktury');
  await page.reload();

  const stats = page.getByRole('region', { name: 'Rok 2026' });
  const fill = (selector: string) =>
    stats
      .locator(selector)
      .first()
      .evaluate((node) => {
        const { backgroundColor, backgroundImage, borderTopStyle } = getComputedStyle(node);
        return { colour: backgroundColor, image: backgroundImage, edge: borderTopStyle };
      });
  for (const bar of ['.months__bar', '.ranks__bar', '.gauge']) expect((await fill(bar)).edge).toBe('solid');
  for (const [part, track] of [
    ['.ranks__bar i', '.ranks__bar'],
    ['.gauge i', '.gauge'],
  ] as const) {
    expect((await fill(part)).colour).not.toBe((await fill(track)).colour);
  }
  for (const of of ['.months__bar', '.legend']) {
    const [done, waiting, overdue] = await Promise.all(
      ['s-paid', 's-pending', 's-overdue'].map((state) => fill(`${of} .${state}`)),
    );
    expect(done!.colour).not.toBe(waiting!.colour);
    expect(overdue!.image).toContain('repeating-linear-gradient');
    expect([done!.image, waiting!.image]).toEqual(['none', 'none']);
  }
});

// The gauge is coloured by state near and over the limit, which forced colours must override too.
for (const [state, cents] of [
  ['near', 190_000_000],
  ['over', 210_000_000],
  ['overImmediate', 260_000_000],
] as const) {
  test(`in forced colours the turnover gauge is filled in the system colour when ${state}`, async ({ page }) => {
    const data = {
      ...emptyAppData(),
      supplier: fixtureProfile(),
      invoices: [fixtureInvoice({ items: [fixtureItem('Vývoj', '1', cents)] })],
    };
    await page.goto('./');
    await page.evaluate(([key, stored]) => localStorage.setItem(key, stored), [
      DATA_KEY,
      JSON.stringify(data),
    ] as const);
    await page.goto('./#faktury');
    await page.reload();

    const gauge = page.getByRole('region', { name: 'Rok 2026' }).locator('.gauge');
    // The border of the gauge is CanvasText.
    const text = await gauge.evaluate((node) => getComputedStyle(node).borderTopColor);
    await expect(gauge.locator('i')).toHaveAttribute('data-state', state);
    await expect(gauge.locator('i')).toHaveCSS('background-color', text);
  });
}

test('in forced colours the receiving page keeps the edges of its card and buttons and the focus', async ({ page }) => {
  await page.goto('./prenos.html');
  const button = page.getByRole('link', { name: 'Přenést ze staré adresy' });
  await expect(button).toBeVisible();
  await expect(page.locator('main > section')).toHaveCSS('border-top-style', 'solid');
  await expect(button).toHaveCSS('border-top-style', 'solid');
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS('outline-style', 'solid');
});
