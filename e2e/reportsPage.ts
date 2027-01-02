import type { Page } from '@playwright/test';
import { listPage } from './listPage';

export const reportsPage = {
  /** The one link of the list, which it has once there is an invoice. */
  link: (page: Page) => page.getByRole('link', { name: 'Přehledy a daně' }),
  open: async (page: Page) => {
    await listPage.open(page);
    await reportsPage.link(page).click();
  },
  heading: (page: Page) => page.getByRole('heading', { level: 1, name: 'Přehledy a daně' }),
  accountantExport: (page: Page) => page.getByText('Pro účetní', { exact: true }),
};
