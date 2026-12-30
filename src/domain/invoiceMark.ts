import { isIsoDate } from './dates';

export type InvoiceMark = 'sent' | 'reminded' | 'paid';

/** The Czech reason `date` cannot be the day an invoice was marked, else null. */
export function markDateProblem(date: string, today: string): string | null {
  if (!isIsoDate(date)) return 'Zadej skutečné datum, třeba 2. 9. 2026.';
  if (date < '2000-01-01') return 'Zkontroluj rok, datum je moc dávné.';
  if (date > today) return 'Datum nemůže být v budoucnosti.';
  return null;
}
