import { describe, expect, it } from 'vitest';
import { periodRange, type Period } from './period';

describe('periodRange', () => {
  it.each<[Period, string, string]>([
    [{ kind: 'month', year: 2028, month: 2 }, '2028-02-01', '2028-02-29'],
    [{ kind: 'month', year: 2026, month: 12 }, '2026-12-01', '2026-12-31'],
    [{ kind: 'quarter', year: 2026, quarter: 1 }, '2026-01-01', '2026-03-31'],
    [{ kind: 'quarter', year: 2026, quarter: 4 }, '2026-10-01', '2026-12-31'],
    [{ kind: 'year', year: 2026 }, '2026-01-01', '2026-12-31'],
    [{ kind: 'month', year: 202, month: 9 }, '0202-09-01', '0202-09-30'],
  ])('covers %o from its first to its last day', (period, from, to) => {
    expect(periodRange(period)).toEqual({ from, to });
  });

  it.each([
    ['2026-09-02', '2026-09-01'],
    ['', '2026-09-01'],
    ['2026-02-30', '2026-03-31'],
  ])('rejects the custom range from "%s" to "%s"', (from, to) => {
    expect(periodRange({ kind: 'custom', from, to })).toBeNull();
  });

  it('accepts a custom range of a single day', () => {
    expect(periodRange({ kind: 'custom', from: '2026-09-02', to: '2026-09-02' })).toEqual({
      from: '2026-09-02',
      to: '2026-09-02',
    });
  });
});
