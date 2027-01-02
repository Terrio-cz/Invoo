import type { Locator, Page } from '@playwright/test';

export const detailPage = {
  paper: (page: Page, number: string) => page.getByRole('article', { name: `Faktura ${number}` }),
  creditPaper: (page: Page, number: string) => page.getByRole('article', { name: `Dobropis ${number}` }),
  title: (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name }),
  allInvoices: (page: Page) => page.getByRole('link', { name: 'Všechny faktury' }),
  edit: (page: Page) => page.getByRole('link', { name: 'Upravit', exact: true }),
  duplicate: (page: Page) => page.getByRole('button', { name: 'Kopírovat', exact: true }),
  remove: (page: Page) => page.getByRole('button', { name: 'Smazat', exact: true }),
  download: (page: Page) => page.getByRole('button', { name: 'Stáhnout PDF' }),
  side: (page: Page) => page.getByRole('complementary'),
  sideSelector: '.case__side',
  summarySelector: '.case__say',
  total: (page: Page) => page.locator('.case__amount'),
  /** The line under the headline that names the invoice. */
  number: (page: Page, number: string) => page.getByRole('complementary').getByText(`Faktura ${number}`),
  /** The checkbox is drawn by the label around it, so the user's click lands on the label text. */
  sentLabel: (scope: Page | Locator) => scope.locator('.toggle').getByText('Odesláno', { exact: true }),
  mark: (page: Page, name: string | RegExp) => page.getByRole('switch', { name }),
  markPaid: (scope: Page | Locator) => scope.getByRole('button', { name: 'Zaplaceno', exact: true }),
  unpay: (page: Page) => page.getByRole('button', { name: 'Vrátit mezi nezaplacené' }),
  changePaidDate: (scope: Page | Locator) => scope.getByRole('button', { name: 'Změnit datum úhrady' }),
  paidDate: (scope: Page | Locator) => scope.getByLabel('Datum úhrady', { exact: true }),
  saveDate: (page: Page) => page.getByRole('button', { name: 'Uložit datum' }),
  cancelDate: (page: Page) => page.getByRole('button', { name: 'Zrušit' }),
};
