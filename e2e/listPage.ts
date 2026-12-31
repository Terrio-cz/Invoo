import type { Page } from '@playwright/test';
import { navLink } from './navigation';

export const listPage = {
  open: (page: Page) => navLink(page, 'Faktury').click(),
  /** The number links of the rows, in the order shown. */
  numbers: (page: Page) => page.getByRole('listitem').getByRole('link', { name: /^2026-/ }),
  numberLink: (page: Page, number: string) => page.getByRole('link', { name: number, exact: true }),
  row: (page: Page, text: string) => page.getByRole('listitem').filter({ hasText: text }),
  rowOf: (page: Page, number: string) =>
    page.getByRole('listitem').filter({ has: page.getByRole('link', { name: number, exact: true }) }),
  rowNumber: '.invoice-row__number',
  openInvoice: (page: Page, number: string) => page.getByRole('link', { name: `Otevřít fakturu ${number}` }),
  openAnyInvoice: (page: Page) => page.getByRole('link', { name: /^Otevřít fakturu/ }),
  editInvoice: (page: Page, number: string) => page.getByRole('link', { name: `Upravit fakturu ${number}` }),
  markPaid: (page: Page, number: string) =>
    page.getByRole('button', { name: `Označit fakturu ${number} jako zaplacenou` }),
  search: (page: Page) => page.getByRole('searchbox', { name: /^Hledat podle/ }),
  found: (page: Page) => page.getByRole('status').filter({ hasText: 'Nalezeno' }),
  sort: (page: Page) => page.getByRole('combobox', { name: 'Řadit faktury' }),
  filter: (page: Page, name: RegExp) => page.getByRole('button', { name }),
  showMore: (page: Page) => page.getByRole('button', { name: 'Zobrazit další' }),
  showAll: (page: Page) => page.getByRole('button', { name: 'Zobrazit všechny' }),
  accountantExport: (page: Page) => page.getByText('Export pro účetní'),
};
