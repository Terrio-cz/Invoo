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
  openInvoice: (page: Page, number: string) => page.getByRole('link', { name: number, exact: true }),
  openAnyInvoice: (page: Page) => page.locator('.invoice-row__number'),
  editInvoice: (page: Page, number: string) => page.getByRole('link', { name: `Upravit fakturu ${number}` }),
  markPaid: (page: Page, number: string) =>
    page.getByRole('button', { name: `Označit fakturu ${number} jako zaplacenou` }),
  search: (page: Page) => page.getByRole('searchbox', { name: /^Hledat podle/ }),
  found: (page: Page) => page.getByRole('status').filter({ hasText: 'Nalezeno' }),
  sort: (page: Page) => page.getByRole('combobox', { name: 'Řadit faktury' }),
  filter: (page: Page, name: RegExp) => page.getByRole('button', { name }),
  filterCount: (page: Page, name: RegExp) => page.getByRole('button', { name }).locator('.filter__count'),
  board: (page: Page) => page.getByRole('region', { name: 'Souhrn' }),
  lateCards: (page: Page) => page.getByRole('list', { name: 'Po splatnosti' }).getByRole('listitem'),
  flights: (page: Page) => page.getByRole('list', { name: 'Na cestě' }).getByRole('listitem'),
  showMore: (page: Page) => page.getByRole('button', { name: 'Zobrazit další' }),
  showAll: (page: Page) => page.getByRole('button', { name: 'Zobrazit všechny' }),
  accountantExport: (page: Page) => page.getByText('Pro účetní'),
};
