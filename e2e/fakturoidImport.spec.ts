import { join } from 'node:path';
import { listPage } from './listPage';
import { expectOneA4Page } from './pdf';
import { expect, test } from './test';

const EXPORT = join(import.meta.dirname, 'fixtures', 'fakturoid.csv');

test('a Fakturoid export is previewed, imported once and printed on one A4', async ({ page, baseURL }) => {
  const foreign: string[] = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith(baseURL ?? '')) foreign.push(request.url());
  });
  await page.goto('./');
  const nav = page.getByRole('navigation', { name: 'Hlavní navigace' });
  await nav.getByRole('link', { name: 'Nastavení' }).click();
  const card = page.getByRole('region', { name: 'Import z Fakturoidu' });
  const input = card.getByLabel('Vybrat soubor z Fakturoidu');
  await input.setInputFiles(EXPORT);

  const lead = card.getByRole('heading', { level: 3 });
  await expect(lead).toHaveText('Přidáme 2 faktury od 01. 07. 2026 do 03. 08. 2026, dohromady za 1 815,00 Kč.');
  await expect(lead).toBeFocused();
  // The cancelled 2026-09-001 is not imported, so Invoo alone would offer its number.
  await expect(card.getByRole('list', { name: 'Na co si dát pozor' })).toContainText(
    'Příští faktuře dej číslo 2026-09-002.',
  );
  await card.getByText('Přeskočíme 3 faktury').click();
  await expect(card.getByText('2026-07-002 (EUR)')).toBeVisible();
  await card.getByRole('button', { name: 'Importovat 2 faktury' }).click();
  await expect(page.getByText('Hotovo. Přidáno: 2 faktury.')).toBeVisible();
  await expect(input).toBeFocused();

  await input.setInputFiles(EXPORT);
  await expect(card.getByText('už v Invoo máš (zůstanou beze změny)')).toHaveCount(1);
  await expect(card.getByRole('button', { name: /^Importovat/ })).toHaveCount(0);

  await nav.getByRole('link', { name: 'Faktury' }).click();
  await listPage.openInvoice(page, '2026-08-001').click();
  const paper = page.getByRole('article', { name: 'Faktura 2026-08-001' });
  await expect(paper).toContainText('Zaokrouhlení');
  await expect(paper.locator('.paper__sum')).toContainText('1 210,00 Kč');
  await expectOneA4Page(page);
  expect(foreign).toEqual([]);
});

test('a file that is not an export says what to do and changes nothing', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Nastavení' }).click();
  const card = page.getByRole('region', { name: 'Import z Fakturoidu' });
  await card
    .getByLabel('Vybrat soubor z Fakturoidu')
    .setInputFiles({ name: 'jine.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') });
  await expect(card.getByRole('alert')).toContainText('Tohle není export faktur z Fakturoidu. Stáhni si ve Fakturoidu');
  await expect(card.getByText('Vybrat soubor z Fakturoidu')).toBeVisible();
});
