import { isCreditNote, type Invoice } from './invoice';

// Act 180/2026 Sb. (EET 2.0) applies from this day.
const FIRST_DAY = '2027-01-01';
// The last day to choose EET OFF for 2027 instead of recording; a later choice is ineffective.
const LAST_OPT_OUT_DAY = '2027-01-11';

export function salesRecordsApply(today: string): boolean {
  return today >= FIRST_DAY;
}

/** Whether to ask how the customers pay: once the duty applies and some customer has paid. */
export function asksAboutSales(invoices: readonly Invoice[], today: string): boolean {
  return salesRecordsApply(today) && invoices.some((invoice) => invoice.paid && !isCreditNote(invoice));
}

export function canStillOptOut(today: string): boolean {
  return today <= LAST_OPT_OUT_DAY;
}
