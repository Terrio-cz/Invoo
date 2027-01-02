import type { Page } from '@playwright/test';

export const creditPage = {
  /** The link on the invoice that starts a credit note. */
  start: (page: Page) => page.getByRole('link', { name: 'Vystavit dobropis' }),
  issue: (page: Page) => page.getByRole('button', { name: /^Vystavit dobropis/ }),
  sentence: (page: Page) => page.locator('.credit__say'),
  paidYes: (page: Page) => page.getByRole('button', { name: 'Už zaplatil' }),
  paidDate: (page: Page) => page.getByLabel('Kdy peníze přišly'),
  reason: (page: Page) => page.getByLabel('Důvod', { exact: true }),
  more: (page: Page) => page.locator('summary', { hasText: 'Jen část, jiné číslo nebo datum' }),
  part: (page: Page) => page.getByRole('button', { name: 'Jen část' }),
  amount: (page: Page, name: string | RegExp = /^(Kolik vrátit|O kolik fakturu snížit)/) => page.getByLabel(name),
  gives: (page: Page) => page.locator('.credit__gives'),
  number: (page: Page) => page.getByLabel('Číslo dobropisu'),
  issueDate: (page: Page) => page.getByLabel('Datum vystavení'),
  alert: (page: Page) => page.getByRole('alert').filter({ hasText: /./ }),
  returned: (page: Page) => page.getByRole('button', { name: 'Peníze vráceny' }),
  notReturned: (page: Page) => page.getByRole('button', { name: 'Peníze ještě nejsou vrácené' }),
};
