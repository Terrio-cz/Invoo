import { csvFile, type CsvCell } from '../domain/csv';
import type { IncomeEntry, IncomeSummary } from '../domain/incomeSummary';
import { lumpSum, type LumpSumRate } from '../domain/lumpSum';
import { INCOME_NOTE } from './texts';

const HEADER: CsvCell[] = [
  'Zaplaceno dne',
  'Číslo faktury',
  'Datum vystavení',
  'Odběratel',
  'IČO odběratele',
  'Dodavatel plátce DPH',
  'Částka na faktuře',
  'Započtený příjem',
  'Nezapočtená částka',
  'Důvod nezapočtení',
];

/** `excluded` is why the invoice does not count; '' for one that does. */
function row({ invoice, total, cents }: IncomeEntry, excluded: string): CsvCell[] {
  return [
    { isoDate: invoice.paidAt ?? '' },
    invoice.number,
    { isoDate: invoice.issueDate },
    invoice.customer.name,
    invoice.customer.ico,
    invoice.supplier.vatPayer ? 'ano' : 'ne',
    { cents: total },
    excluded ? '' : { cents },
    excluded ? { cents } : '',
    excluded,
  ];
}

/** The invoices of the summary, then its figures; summing the counted-income column gives the income. */
export function incomeSummaryCsv(summary: IncomeSummary, rate: LumpSumRate): string {
  const { year, counted, undated, otherSupplier } = summary;
  const result = lumpSum(counted.cents, rate, year);
  const expenses: CsvCell = result ? { cents: result.cents } : `neznámé, stropy pro rok ${year} Invoo nemá ověřené`;
  const figures: CsvCell[][] = [
    ['Rok', String(year)],
    ['Příjmy celkem', { cents: counted.cents }],
    [`Výdaje paušálem ${rate} %`, expenses],
  ];
  if (result) {
    figures.push(['Strop výdajů', { cents: result.capCents }]);
    figures.push(['Odhad základu daně', { cents: result.taxBaseCents }]);
  }
  if (undated.entries.length > 0) {
    figures.push(['Zaplaceno bez data úhrady (nezapočteno)', { cents: undated.cents }]);
  }
  if (otherSupplier.entries.length > 0) {
    figures.push(['Jiné IČO dodavatele (nezapočteno)', { cents: otherSupplier.cents }]);
  }
  figures.push(['Poznámka', INCOME_NOTE]);
  return csvFile([
    HEADER,
    ...counted.entries.map((entry) => row(entry, '')),
    ...undated.entries.map((entry) => row(entry, 'Bez data úhrady')),
    ...otherSupplier.entries.map((entry) => row(entry, 'Jiné IČO dodavatele')),
    [],
    ...figures,
  ]);
}

export function incomeSummaryFileName(year: number): string {
  return `invoo-prijmy-${String(year).padStart(4, '0')}.csv`;
}
