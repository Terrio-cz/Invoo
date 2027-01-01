import type { Page } from '@playwright/test';

export function navLink(page: Page, name: 'Faktury' | 'Nová faktura' | 'Nastavení') {
  return page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name });
}
