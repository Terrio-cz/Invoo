import { describe, expect, it } from 'vitest';
import { markDateProblem } from './invoiceMark';

const INVALID = 'Zadej skutečné datum, třeba 2. 9. 2026.';
const TOO_OLD = 'Zkontroluj rok, datum je moc dávné.';

describe('markDateProblem', () => {
  it.each([
    ['', INVALID],
    ['2026-02-30', INVALID],
    ['0202-09-02', TOO_OLD],
    ['1999-12-31', TOO_OLD],
    ['2026-09-03', 'Datum nemůže být v budoucnosti.'],
    ['2026-09-02', null],
    ['2024-02-29', null],
    ['2000-01-01', null],
  ])('judges "%s" on 2026-09-02 as %s', (date, problem) => {
    expect(markDateProblem(date, '2026-09-02')).toBe(problem);
  });
});
