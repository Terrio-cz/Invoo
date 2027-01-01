import { describe, expect, it } from 'vitest';
import { isVatPeriod, lastFinishedVatPeriod, vatPeriodKey } from './vatPeriod';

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

describe('isVatPeriod', () => {
  it('takes a whole period of the kind asked for, and nothing else', () => {
    expect(isVatPeriod({ kind: 'month', year: 2026, month: 12 }, 'month')).toBe(true);
    expect(isVatPeriod({ kind: 'quarter', year: 2026, quarter: 4 }, 'quarter')).toBe(true);
    expect(isVatPeriod({ kind: 'quarter', year: 2026, quarter: 4 }, 'month')).toBe(false);
    expect(isVatPeriod({ kind: 'month', year: 2026, month: 13 }, 'month')).toBe(false);
    expect(isVatPeriod({ kind: 'month', year: 2026.5, month: 1 }, 'month')).toBe(false);
    expect(isVatPeriod({ kind: 'quarter', year: 2026, quarter: '1' }, 'quarter')).toBe(false);
    expect(isVatPeriod({ kind: 'quarter', year: 2026 }, 'quarter')).toBe(false);
    expect(isVatPeriod(null, 'month')).toBe(false);
    expect(isVatPeriod('2026-12', 'month')).toBe(false);
  });
});
