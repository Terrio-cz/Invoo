import type { Page } from '@playwright/test';
import { navLink } from './navigation';

export const settingsPage = {
  open: (page: Page) => navLink(page, 'Nastavení').click(),
  supplierName: (page: Page) => page.getByLabel('Jméno nebo název firmy'),
  ico: (page: Page) => page.getByLabel('IČO', { exact: true }),
  street: (page: Page) => page.getByLabel('Ulice a číslo'),
  zip: (page: Page) => page.getByLabel('PSČ', { exact: true }),
  city: (page: Page) => page.getByLabel('Město', { exact: true }),
  vatPayer: (page: Page) => page.getByRole('button', { name: 'Ano, jsem', exact: true }),
  nonPayer: (page: Page) => page.getByRole('button', { name: 'Ne, nejsem', exact: true }),
  dic: (page: Page) => page.getByLabel('DIČ', { exact: true }),
  accountNumber: (page: Page) => page.getByLabel('Číslo účtu', { exact: true }),
  /** What the account means for the invoice, or what is wrong with it. */
  accountState: (page: Page) => page.locator('#s-account-state'),
  save: (page: Page) => page.getByRole('button', { name: 'Uložit údaje' }),
  downloadBackup: (page: Page) => page.getByRole('button', { name: 'Stáhnout zálohu', exact: true }),
  restoreFile: (page: Page) => page.getByLabel('Vrátit data ze zálohy'),
  confirmRestore: (page: Page) => page.getByRole('button', { name: 'Obnovit data' }),
  jumpLinks: (page: Page) => page.getByRole('navigation', { name: 'Části nastavení' }),
  lookOptions: (page: Page) => page.getByText('Barva a řádek dole', { exact: true }),
  brandFooter: (page: Page) => page.getByText('Řádek „Vystaveno v Invoo“', { exact: true }),
  lookPreview: (page: Page) => page.getByRole('figure', { name: 'Náhled vzhledu faktury' }),
};
