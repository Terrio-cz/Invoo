import { describe, expect, it } from 'vitest';
import { incomeOf } from '../test/taxReturnCheck';
import { fixtureInvoice } from '../test/invoiceFixture';
import { incomeSummary } from './incomeSummary';
import { taxReturnFigures } from './taxReturnFigures';

const UNPUBLISHED =
  'Finanční správa zatím nezveřejnila podobu souboru pro rok 2026 (ověřeno 1. 1. 2027). Čísla z přehledu opiš do přiznání ručně.';
const UNSUPPORTED = 'Soubor pro přiznání umíme jen za roky 2024 a 2025.';
const NO_INVOICE = 'V roce 2025 není žádná tvoje zaplacená faktura s datem úhrady, není co předvyplnit.';
const TOO_HIGH = 'Součet příjmů je pro přiznání moc vysoký. Zkontroluj částky na fakturách.';
const NO_INCOME =
  'Započtené příjmy za rok 2025 vycházejí po zaokrouhlení na celé koruny nula nebo méně. Takový rok vyplň v přiznání ručně.';

/** The only invoice of 2025 is paid and dated, but the own IČO is another one. */
const otherSupplierOnly = incomeSummary([fixtureInvoice({ paid: true, paidAt: '2025-06-30' })], '90000005', 2025);

describe('taxReturnFigures', () => {
  it.each([
    ['2026, whose form is not published', incomeOf(2026, 100_000), UNPUBLISHED],
    ['2023', incomeOf(2023, 100_000), UNSUPPORTED],
    ['2027', incomeOf(2027, 100_000), UNSUPPORTED],
    ['a year without an invoice', incomeOf(2025), NO_INVOICE],
    ['a year with invoices of another IČO only', otherSupplierOnly, NO_INVOICE],
    ['a refund of the whole income', incomeOf(2025, 100_000, -100_000), NO_INCOME],
    ['a refund above the income', incomeOf(2025, 100_000, -100_001), NO_INCOME],
    ['an income that rounds to 0 Kč', incomeOf(2025, 49), NO_INCOME],
    ['a sum that is no longer exact', incomeOf(2025, 2 ** 52, 2 ** 52), TOO_HIGH],
  ])('refuses %s', (_, summary, problem) => {
    expect(taxReturnFigures(summary, 60)).toEqual({ ok: false, problem });
  });

  it.each([
    ['2024', incomeOf(2024, 100_000), { income: 1_000, expenses: 600, difference: 400 }],
    ['an income that rounds to 1 Kč', incomeOf(2025, 50), { income: 1, expenses: 0, difference: 1 }],
    [
      'the highest exact sum',
      incomeOf(2025, 2 ** 52, 2 ** 52 - 1),
      { income: 90_071_992_547_410, expenses: 1_200_000, difference: 90_071_991_347_410 },
    ],
  ])('accepts %s', (_, summary, lines) => {
    expect(taxReturnFigures(summary, 60)).toMatchObject({ ok: true, lines });
  });
});
