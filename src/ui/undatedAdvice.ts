import type { IncomeEntry } from '../domain/incomeSummary';

/** Where to fill in the missing dates. A refund has its own; any other credit note takes the one of its invoice. */
export function undatedAdvice(entries: readonly IncomeEntry[]): string {
  const refund = entries.some(({ invoice }) => invoice.creditOf?.refund);
  return `Datum doplníš v detailu faktury${refund ? ', u vrácených peněz v detailu dobropisu' : ''}.`;
}
