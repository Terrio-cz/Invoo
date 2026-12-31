import type { Locator, Page } from '@playwright/test';

export const detailPage = {
  paper: (page: Page, number: string) => page.getByRole('article', { name: `Faktura ${number}` }),
  title: (page: Page, name: string | RegExp) => page.getByRole('heading', { level: 1, name }),
  allInvoices: (page: Page) => page.getByRole('link', { name: 'Všechny faktury' }),
  edit: (page: Page) => page.getByRole('link', { name: 'Upravit' }),
  duplicate: (page: Page) => page.getByRole('button', { name: 'Duplikovat' }),
  remove: (page: Page) => page.getByRole('button', { name: 'Smazat fakturu' }),
  download: (page: Page) => page.getByRole('button', { name: 'Stáhnout PDF' }),
  side: (page: Page) => page.getByRole('complementary'),
  sideSelector: '.detail__side',
  summarySelector: '.detail__summary',
  total: (page: Page) => page.locator('.detail__total'),
  /** The checkbox is drawn by the label around it, so the user's click lands on the label text. */
  sentLabel: (scope: Page | Locator) => scope.getByText('Odesláno', { exact: true }),
  mark: (page: Page, name: string | RegExp) => page.getByRole('switch', { name }),
  markPaid: (scope: Page | Locator) => scope.getByRole('button', { name: 'Označit jako zaplacenou' }),
  unpay: (page: Page) => page.getByRole('button', { name: 'Vrátit mezi nezaplacené' }),
  changePaidDate: (scope: Page | Locator) => scope.getByRole('button', { name: 'Změnit datum úhrady' }),
  paidDate: (scope: Page | Locator) => scope.getByLabel('Datum úhrady', { exact: true }),
  saveDate: (page: Page) => page.getByRole('button', { name: 'Uložit datum' }),
  cancelDate: (page: Page) => page.getByRole('button', { name: 'Zrušit' }),
};
