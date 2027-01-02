import type { CreditBalance } from '../domain/creditBalance';
import { csvFile, type CsvCell } from '../domain/csv';
import { isIsoDate } from '../domain/dates';
import { importedRoundingCents, isImportedRounding } from '../domain/importedItems';
import { VAT_RATES, type Invoice } from '../domain/invoice';
import { sortInvoices } from '../domain/invoiceSort';
import { getStatus } from '../domain/invoiceStatus';
import { filledItems, invoiceTotals } from '../domain/invoiceTotals';
import type { DateRange, Period } from '../domain/period';
import { vatPeriodDate } from '../domain/vatSummary';
import { documentKind, statusText } from './texts';

export type ExportDate = 'issueDate' | 'taxableSupplyDate';

/**
 * The date that puts a document into a period. A non-payer's paper shows no DUZP, so theirs is the issue date. By
 * DUZP a payer's credit note counts on the day that decides its VAT period, as in the VAT report.
 */
export function exportDateOf(invoice: Invoice, by: ExportDate): string {
  if (!invoice.supplier.vatPayer || by === 'issueDate') return invoice.issueDate;
  return vatPeriodDate(invoice);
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
  'Zaokrouhlení',
  'Celkem',
  'Zaplaceno dne',
  'Stav',
  'Doklad',
  'Opravuje fakturu',
  'Důvod opravy',
];

/**
 * `balances` are those of all stored documents: a credit note outside the export still cancels its invoice.
 * One row per document, by number; the amounts are those of the document itself, negative for a credit note.
 * The rounding of an imported payer's invoice is no supply at 0 %, so it has its own column; a non-payer's whole
 * total is in theirs already.
 */
export function accountantCsv(
  invoices: readonly Invoice[],
  balances: ReadonlyMap<string, CreditBalance>,
  today: string,
): string {
  const rows = invoices.map((invoice) => {
    const totals = invoiceTotals(invoice);
    return { invoice, totals, total: totals.totalCents };
  });
  const lines = sortInvoices(rows, { key: 'number', direction: 'asc' }).map(({ invoice, totals }): CsvCell[] => {
    const { vatPayer } = invoice.supplier;
    const roundingCents = vatPayer ? importedRoundingCents(invoice) : 0;
    const onlyRounding =
      roundingCents !== 0 &&
      !filledItems(invoice.items).some((item) => item.vatRate === 0 && !isImportedRounding(item));
    const rateCells = VAT_RATES.flatMap((rate): CsvCell[] => {
      const found = totals.rates.find((entry) => entry.rate === rate);
      const supplyCents = (found?.baseCents ?? 0) - (rate === 0 ? roundingCents : 0);
      const base: CsvCell = found && !(rate === 0 && onlyRounding) ? { cents: supplyCents } : '';
      const vat: CsvCell = found ? { cents: found.vatCents } : '';
      return rate > 0 ? [base, vat] : [base];
    });
    return [
      invoice.number,
      { isoDate: invoice.issueDate },
      { isoDate: vatPayer ? vatPeriodDate(invoice) : '' },
      { isoDate: invoice.dueDate },
      invoice.customer.name,
      invoice.customer.ico,
      invoice.customer.dic,
      ...rateCells,
      totals.reverseChargeCents === undefined ? '' : { cents: totals.reverseChargeCents },
      vatPayer ? '' : { cents: totals.totalCents },
      roundingCents === 0 ? '' : { cents: roundingCents },
      { cents: totals.totalCents },
      { isoDate: invoice.paid ? (invoice.paidAt ?? '') : '' },
      statusText(invoice, getStatus(invoice, today, balances.get(invoice.id))),
      documentKind(invoice),
      invoice.creditOf?.number ?? '',
      invoice.creditOf?.reason ?? '',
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
