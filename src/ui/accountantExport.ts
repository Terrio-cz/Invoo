import { csvFile, type CsvCell } from '../domain/csv';
import { isIsoDate } from '../domain/dates';
import { VAT_RATES, type Invoice } from '../domain/invoice';
import { sortInvoices } from '../domain/invoiceSort';
import { getStatus } from '../domain/invoiceStatus';
import { invoiceTotals } from '../domain/invoiceTotals';
import type { DateRange, Period } from '../domain/period';
import { STATUS_LABEL } from './texts';

export type ExportDate = 'issueDate' | 'taxableSupplyDate';

/** The date that puts an invoice into a period. A non-payer's paper shows no DUZP, so theirs is the issue date. */
export function exportDateOf(invoice: Invoice, by: ExportDate): string {
  return invoice.supplier.vatPayer ? invoice[by] : invoice.issueDate;
}

/** The invoices inside the range, and those without a usable date, which no range can hold. */
export function selectForExport(
  invoices: readonly Invoice[],
  by: ExportDate,
  range: DateRange | null,
): { selected: Invoice[]; undated: Invoice[] } {
  const undated = invoices.filter((invoice) => !isIsoDate(exportDateOf(invoice, by)));
  const selected = invoices.filter((invoice) => {
    const date = exportDateOf(invoice, by);
    return range !== null && isIsoDate(date) && date >= range.from && date <= range.to;
  });
  return { selected, undated };
}

const HEADER: CsvCell[] = [
  'Číslo faktury',
  'Datum vystavení',
  'DUZP',
  'Datum splatnosti',
  'Odběratel',
  'IČO',
  'DIČ',
  ...VAT_RATES.flatMap((rate) => [`Základ ${rate} %`, ...(rate > 0 ? [`DPH ${rate} %`] : [])]),
  'Základ v přenesené daňové povinnosti',
  'Částka neplátce DPH',
  'Celkem',
  'Zaplaceno dne',
  'Stav',
];

/** One row per invoice, by number; the amounts are those of the invoice itself. */
export function accountantCsv(invoices: readonly Invoice[], today: string): string {
  const rows = invoices.map((invoice) => {
    const totals = invoiceTotals(invoice);
    return { invoice, totals, total: totals.totalCents };
  });
  const lines = sortInvoices(rows, { key: 'number', direction: 'asc' }).map(({ invoice, totals }): CsvCell[] => {
    const { vatPayer } = invoice.supplier;
    const rateCells = VAT_RATES.flatMap((rate): CsvCell[] => {
      const found = totals.rates.find((entry) => entry.rate === rate);
      const base: CsvCell = found ? { cents: found.baseCents } : '';
      const vat: CsvCell = found ? { cents: found.vatCents } : '';
      return rate > 0 ? [base, vat] : [base];
    });
    return [
      invoice.number,
      { isoDate: invoice.issueDate },
      { isoDate: vatPayer ? invoice.taxableSupplyDate : '' },
      { isoDate: invoice.dueDate },
      invoice.customer.name,
      invoice.customer.ico,
      invoice.customer.dic,
      ...rateCells,
      totals.reverseChargeCents === undefined ? '' : { cents: totals.reverseChargeCents },
      vatPayer ? '' : { cents: totals.totalCents },
      { cents: totals.totalCents },
      { isoDate: invoice.paid ? (invoice.paidAt ?? '') : '' },
      STATUS_LABEL[getStatus(invoice, today)],
    ];
  });
  return csvFile([HEADER, ...lines]);
}

function periodSlug(period: Period): string {
  if (period.kind === 'custom') return `${period.from}-az-${period.to}`;
  const year = String(period.year).padStart(4, '0');
  if (period.kind === 'month') return `${year}-${String(period.month).padStart(2, '0')}`;
  if (period.kind === 'quarter') return `${year}-Q${period.quarter}`;
  return year;
}

export function accountantFileName(period: Period, by: ExportDate): string {
  return `invoo-faktury-${periodSlug(period)}-podle-${by === 'issueDate' ? 'vystaveni' : 'duzp'}.csv`;
}
