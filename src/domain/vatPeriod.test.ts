import { describe, expect, it } from 'vitest';
import { lastFinishedVatPeriod, vatPeriodKey } from './vatPeriod';

describe('lastFinishedVatPeriod', () => {
  it.each([
    ['2027-01-15', '2026-12', '2026-Q4'],
    ['2026-12-31', '2026-11', '2026-Q3'],
    ['2026-04-01', '2026-03', '2026-Q1'],
  ])('on %s is %s or %s', (today, month, quarter) => {
    expect(vatPeriodKey(lastFinishedVatPeriod(today, 'month'))).toBe(month);
    expect(vatPeriodKey(lastFinishedVatPeriod(today, 'quarter'))).toBe(quarter);
  });
});
