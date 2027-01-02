import type { Page } from '@playwright/test';
import { expect, test } from './test';

// Otherwise the worker fetches every part of the app ahead, also one nobody asked for.
test.use({ serviceWorkers: 'block' });

/** The CSV of a Czech Excel: semicolons, CRLF and windows-1250, here only for the letters used below. */
function excelCsv(...rows: string[]): Buffer {
  const codes: Record<string, number> = { á: 0xe1, é: 0xe9, í: 0xed, ů: 0xf9, ň: 0xf2, ě: 0xec, š: 0x9a, Č: 0xc8 };
  const bytes = [...rows.map((row) => `${row}\r\n`).join('')].map((letter) => codes[letter] ?? letter.charCodeAt(0));
  return Buffer.from(bytes);
}

const LIST = excelCsv(
  'Firma;Ulice;Město;PSC;ICO;DIC;Telefon',
  'Kůň a syn s.r.o.;Vymyšlená 1;Lhota;11000;90000005;CZ90000005;1',
  'Ukázka Brno;Zkušební 22;Brno;60200;1121;;2',
  'Černá stáj;;;;12345678;;3',
);
const csv = (buffer: Buffer, name = 'odberatele.csv') => ({ name, mimeType: 'text/csv', buffer });

const card = (page: Page) => page.getByRole('region', { name: 'Uložení odběratelé' });
const input = (page: Page) => card(page).getByLabel('Importovat CSV');
const lead = (page: Page) => card(page).getByRole('heading', { level: 3 });
const button = (page: Page, name: string) => card(page).getByRole('button', { name, exact: true });

async function openSettings(page: Page): Promise<void> {
  await page.goto('./#nastaveni');
  await expect(input(page)).toBeAttached();
}

test('a list saved by Excel is previewed, imported once and never leaves the browser', async ({ page, baseURL }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  const importCode = () => requests.filter((url) => /assets\/(CustomerPicked|readCustomerFile)-/.test(url));
  await openSettings(page);
  await page.waitForLoadState('networkidle');
  expect(importCode()).toEqual([]);

  await input(page).setInputFiles(csv(LIST));
  await expect(lead(page)).toHaveText('Přidáme 3 odběratele.');
  await expect(lead(page)).toBeFocused();
  expect(importCode()).not.toEqual([]);
  await expect(card(page)).toContainText('Zkontroluj, že ve jménech sedí háčky a čárky.');
  await expect(card(page).getByRole('list', { name: 'Na co si dát pozor' })).toContainText('Černá stáj');
  await button(page, 'Zrušit').click();
  await expect(input(page)).toBeFocused();
  await expect(card(page)).toContainText('Odběratel se uloží sám');

  await input(page).setInputFiles(csv(LIST));
  await button(page, 'Importovat 3 odběratele').click();
  await expect(page.getByText('Hotovo. Přidáno: 3 odběratelé.')).toBeVisible();
  await expect(input(page)).toBeFocused();
  await expect(card(page).getByRole('listitem').filter({ hasText: 'Kůň a syn s.r.o.' })).toContainText(
    'IČO 90000005 · Lhota',
  );

  await page.reload();
  await input(page).setInputFiles(csv(LIST));
  await expect(lead(page)).toHaveText('Všechny odběratele ze souboru už máš.');
  await expect(button(page, 'Zavřít')).toBeVisible();
  await expect(card(page).getByRole('button', { name: /^Importovat/ })).toHaveCount(0);
  const foreign = requests.filter((url) => /^https?:/.test(url) && !url.startsWith(baseURL ?? ''));
  expect(foreign).toEqual([]);
});

test('a list whose name column is not recognised asks for it alone, then imports', async ({ page }) => {
  await openSettings(page);
  await input(page).setInputFiles(csv(Buffer.from('Kdo;Kód\nJan Vzorný;90000005\nJana Zkušební;1121\n')));
  await expect(lead(page)).toHaveText('Nepoznali jsme, ve kterém sloupci je název odběratele. Vyber ho.');
  await expect(card(page).getByLabel('IČO').locator('option:checked')).toHaveText('Kód (např. 90000005)');
  await card(page).getByLabel('Název odběratele').selectOption('Kdo (např. Jan Vzorný)');
  await button(page, 'Importovat 2 odběratele').click();
  await expect(card(page).getByRole('listitem').filter({ hasText: 'Jana Zkušební' })).toContainText('IČO 00001121');
});

test('a suggested column the user turned down stays out when the heading changes', async ({ page }) => {
  await openSettings(page);
  await input(page).setInputFiles(csv(Buffer.from('Jan Vzorný;90000005\nJana Zkušební;90000013\n')));
  const ico = card(page).getByLabel('IČO');
  await expect(ico).toHaveValue('1');
  await ico.selectOption('V souboru není');
  const heading = card(page).getByRole('switch', { name: 'První řádek jsou nadpisy sloupců' });
  await heading.press('Space');
  await expect(heading).toBeChecked();
  await expect(ico).toHaveValue('');
  await heading.press('Space');
  await expect(heading).not.toBeChecked();
  await expect(ico).toHaveValue('');
});

test('a first row of unknown words can be made the heading while the name is being chosen', async ({ page }) => {
  await openSettings(page);
  const list = 'Kdo;Kde\nJan Vzorný;Brno\nJana Zkušební;Lhota\n';
  await input(page).setInputFiles(csv(Buffer.from(list)));
  await expect(lead(page)).toHaveText('Nepoznali jsme, ve kterém sloupci je název odběratele. Vyber ho.');
  await expect(card(page).getByRole('button', { name: /^Importovat/ })).toHaveCount(0);

  const name = card(page).getByLabel('Název odběratele');
  await name.focus();
  await name.selectOption('Sloupec 1 (např. Kdo)');
  await expect(lead(page)).toHaveText('Přidáme 3 odběratele.');
  await expect(name).toBeFocused();
  // Two unknown words over words: only the user can tell that they are headings.
  const heading = card(page).getByRole('switch', { name: 'První řádek jsou nadpisy sloupců' });
  await heading.press('Space');
  await expect(lead(page)).toHaveText('Přidáme 2 odběratele.');
  await expect(heading).toBeFocused();
  await card(page).getByLabel('Město').selectOption('Kde (např. Brno)');
  await button(page, 'Importovat 2 odběratele').click();
  await expect(card(page).getByRole('listitem').filter({ hasText: 'Jan Vzorný' })).toContainText('Brno');
  await expect(card(page).getByRole('button', { name: 'Smazat odběratele Kdo' })).toHaveCount(0);
});

test('a heading that is none can be taken back, and the name is asked for', async ({ page }) => {
  await openSettings(page);
  await input(page).setInputFiles(csv(Buffer.from('Firma;Obec\nAlfa;Brno\n')));
  await card(page).getByText('Sloupce v souboru').click();
  await card(page).getByText('První řádek jsou nadpisy sloupců').click();
  await expect(lead(page)).toHaveText('Nepoznali jsme, ve kterém sloupci je název odběratele. Vyber ho.');
  await expect(lead(page)).toBeFocused();
});

test('a column taken back by keyboard leaves the focus on its select', async ({ page }) => {
  await openSettings(page);
  await input(page).setInputFiles(csv(Buffer.from('Firma;PSČ\nAlfa;60200\n')));
  await card(page).getByText('Sloupce v souboru').click();
  const heading = card(page).getByRole('switch', { name: 'První řádek jsou nadpisy sloupců' });
  await heading.press('Space');
  const street = card(page).getByLabel('Ulice a číslo');
  await street.selectOption('Sloupec 2 (např. PSČ)');
  await heading.press('Space');
  await street.press('ArrowUp');
  await expect(street).toHaveValue('');
  await expect(street).toBeFocused();
});

test('a first row that is the only one cannot be a heading', async ({ page }) => {
  await openSettings(page);
  await input(page).setInputFiles(csv(Buffer.from('Jan Vzorný;Brno\n')));
  const heading = card(page).getByRole('switch', { name: 'První řádek jsou nadpisy sloupců' });
  await heading.press('Space');
  await expect(card(page).getByRole('alert')).toHaveText('Pod prvním řádkem nic není, takže to nadpisy být nemůžou.');
  await expect(heading).not.toBeChecked();
  await card(page).getByLabel('Název odběratele').selectOption('Sloupec 1 (např. Jan Vzorný)');
  await expect(lead(page)).toHaveText('Přidáme 1 odběratele.');
  await expect(card(page).getByRole('alert')).toHaveCount(0);
});

test('an Excel workbook is refused with what to do about it', async ({ page }) => {
  await openSettings(page);
  await input(page).setInputFiles({
    name: 'odberatele.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
  });
  await expect(card(page).getByRole('alert')).toHaveText(
    'Tohle je sešit Excelu. Otevři ho v Excelu, dej Uložit jako a vyber typ CSV UTF-8.',
  );
  await expect(card(page).getByText('Importovat CSV')).toBeVisible();
});

test('the preview of long names and columns fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await openSettings(page);
  const long = 'x'.repeat(150);
  await input(page).setInputFiles(csv(Buffer.from(`${long};${long}y\n${long};${long}\n;Brno\n`), `${long}.csv`));
  await card(page).getByLabel('Název odběratele').selectOption({ index: 1 });
  await card(page).getByText('Podrobnosti').click();
  await expect(card(page).getByText(`Soubor: ${long}.csv`)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
