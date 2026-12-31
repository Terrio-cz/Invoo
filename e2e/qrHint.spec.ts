import { readFileSync } from 'node:fs';
import { restoreBackup } from './forms';
import { expect, test } from './test';

const fixture = readFileSync(new URL('./fixtures/backup-v1.json', import.meta.url), 'utf8');

/** The v1 fixture whose invoice holds this bank account. */
function backupWithAccount(account: string) {
  const data = JSON.parse(fixture) as { invoices: { bankAccount: string }[] };
  data.invoices[0]!.bankAccount = account;
  return { name: 'zaloha.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) };
}

for (const [name, account, hint] of [
  ['an account of spaces only asks for the number', '   ', 'Nejdřív doplň číslo účtu v nastavení.'],
  ['an account is named', '19-2000145399/0800', 'Z účtu 19-2000145399/0800, částky a variabilního symbolu.'],
] as const) {
  test(`the QR payment hint of an invoice with ${name}`, async ({ page }) => {
    await page.goto('./');
    await restoreBackup(page, backupWithAccount(account));
    await page.getByRole('navigation', { name: 'Hlavní navigace' }).getByRole('link', { name: 'Faktury' }).click();
    await page.getByRole('link', { name: 'Upravit fakturu 2025-03-001' }).click();

    await expect(page.getByText(hint)).toBeVisible();
  });
}
