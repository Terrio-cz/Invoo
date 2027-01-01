import { describe, expect, it } from 'vitest';
import { incomeOf } from '../test/taxReturnCheck';
import { taxReturnProblem } from './taxReturnProblem';

const UNPUBLISHED =
  'Finanční správa zatím nezveřejnila podobu souboru pro rok 2026 (ověřeno 1. 1. 2027). Čísla z přehledu opiš do přiznání ručně.';
const UNSUPPORTED = 'Soubor pro přiznání umíme jen za roky 2024 a 2025.';
const NO_INVOICE = 'V roce 2025 není žádná zaplacená faktura s datem úhrady, není co předvyplnit.';
const TOO_HIGH = 'Součet příjmů je pro přiznání moc vysoký. Zkontroluj částky na fakturách.';
const NO_INCOME = 'Vrácené platby vyrovnaly nebo převýšily příjmy. Takový rok vyplň v přiznání ručně.';

describe('taxReturnProblem', () => {
  it.each<[string, number, number[], string | null]>([
    ['refuses 2026, whose form is not published', 2026, [100_000], UNPUBLISHED],
    ['refuses 2023', 2023, [100_000], UNSUPPORTED],
    ['refuses 2027', 2027, [100_000], UNSUPPORTED],
    ['refuses a year without a counted invoice', 2025, [], NO_INVOICE],
    ['refuses a refund of the whole income', 2025, [100_000, -100_000], NO_INCOME],
    ['refuses a refund above the income', 2025, [100_000, -100_001], NO_INCOME],
    ['refuses an income that rounds to 0 Kč', 2025, [49], NO_INCOME],
    ['accepts an income that rounds to 1 Kč', 2025, [50], null],
    ['accepts the highest exact sum', 2025, [2 ** 52, 2 ** 52 - 1], null],
    ['refuses a sum that is no longer exact', 2025, [2 ** 52, 2 ** 52], TOO_HIGH],
    ['accepts 2024', 2024, [100_000], null],
  ])('%s', (_, year, amounts, problem) => {
    expect(taxReturnProblem(incomeOf(year, ...amounts), 60)).toBe(problem);
  });
});
