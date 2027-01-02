import { csvFile, type CsvCell } from '../domain/csv';
import { VAT_TREATMENTS } from '../domain/invoice';
import { hasOwnIco } from '../domain/ownSupplier';
import type { SupplierProfile } from '../domain/supplierProfile';
import { vatPeriodKey, type VatPeriod } from '../domain/vatPeriod';
import { vatPeriodDate, type VatEntry, type VatSummary } from '../domain/vatSummary';
import { INCOME_ALL_SUPPLIERS, INCOME_UNSAVED_PROFILE } from './incomeText';
import { documentKind } from './texts';
import {
  nonPayerText,
  VAT_CREDIT_NOTE,
  VAT_NOTE,
  vatRoundingText,
  vatRowLabel,
  vatSummaryTitle,
} from './vatSummaryText';

const HEADER: CsvCell[] = [
  'DUZP',
  'Číslo faktury',
  'Datum vystavení',
  'Odběratel',
  'DIČ odběratele',
  'Základ 21 %',
  'DPH 21 %',
  'Základ 12 %',
  'DPH 12 %',
  'Základ 0 %',
  'Základ v přenesené daňové povinnosti',
  'Základ celkem',
  'DPH celkem',
  'Zaokrouhlení',
  'Nezapočtený základ',
  'Nezapočtená DPH',
  'Důvod nezapočtení',
  'Doklad',
  'Opravuje fakturu',
];

const UNDATED = 'Bez DUZP';
const OTHER_SUPPLIER = 'Jiné IČO dodavatele';

/** A base and, except at 0 % and under the reverse charge, a VAT column per treatment; empty where unused. */
function treatmentCells({ totals, rates }: VatEntry): CsvCell[] {
  return VAT_TREATMENTS.flatMap((treatment): CsvCell[] => {
    if (treatment === 'reverseCharge') {
      return [totals.reverseChargeCents === undefined ? '' : { cents: totals.reverseChargeCents }];
    }
    const rate = rates.find((r) => r.rate === treatment);
    const base: CsvCell = rate ? { cents: rate.baseCents } : '';
    return treatment === 0 ? [base] : [base, rate ? { cents: rate.vatCents } : ''];
  });
}

/**
 * `excluded` is why the invoice does not count; '' for one that does. The rounding of an imported invoice is in no
 * base, so a counted row adds up to the invoice's total only with its own column.
 */
function row(entry: VatEntry, excluded: string): CsvCell[] {
  const { invoice, totals, baseCents, roundingCents } = entry;
  const amounts: CsvCell[] = [{ cents: baseCents }, { cents: totals.vatCents }];
  const counted = [...treatmentCells(entry), ...amounts, roundingCents === 0 ? '' : { cents: roundingCents }];
  return [
    { isoDate: vatPeriodDate(invoice) },
    invoice.number,
    { isoDate: invoice.issueDate },
    invoice.customer.name,
    invoice.customer.dic,
    ...(excluded ? counted.map(() => '') : counted),
    ...(excluded ? [...amounts, excluded] : ['', '', '']),
    documentKind(invoice),
    invoice.creditOf?.number ?? '',
  ];
}

/** The invoices of the summary, then its figures; a column sums to the summary's figure. */
export function vatSummaryCsv(
  summary: VatSummary,
  profile: SupplierProfile | null,
  profileSaved: boolean,
  today: string,
): string {
  const { period, range, counted, undated, otherSupplier, nonPayerCount } = summary;
  const figures: CsvCell[][] = [
    [vatSummaryTitle(period)],
    ['Od', { isoDate: range.from }],
    ['Do', { isoDate: range.to }],
    ['Stav k', { isoDate: today }],
  ];
  if (profile?.party.name) figures.push(['Dodavatel', profile.party.name]);
  if (profile && hasOwnIco(profile.party.ico)) figures.push(['IČO dodavatele', profile.party.ico]);
  if (summary.allSuppliers) figures.push(['Upozornění', INCOME_ALL_SUPPLIERS]);
  else if (!profileSaved) figures.push(['Upozornění', INCOME_UNSAVED_PROFILE]);
  for (const { treatment, baseCents, vatCents } of counted.rows) {
    figures.push([vatRowLabel(treatment), { cents: baseCents }, vatCents === null ? '' : { cents: vatCents }]);
  }
  figures.push(['Celkem', { cents: counted.baseCents }, { cents: counted.vatCents }]);
  if (counted.roundingCents !== 0) figures.push([vatRoundingText(counted.roundingCents)]);
  for (const [group, reason] of [
    [undated, UNDATED],
    [otherSupplier, OTHER_SUPPLIER],
  ] as const) {
    if (group.entries.length > 0) {
      figures.push([`${reason} (nezapočteno)`, { cents: group.baseCents }, { cents: group.vatCents }]);
    }
  }
  if (nonPayerCount > 0) figures.push([nonPayerText(nonPayerCount)]);
  const listed = [counted, undated, otherSupplier].flatMap((group) => group.entries);
  if (listed.some(({ invoice }) => invoice.creditOf)) figures.push([VAT_CREDIT_NOTE]);
  figures.push(['Poznámka', VAT_NOTE]);
  return csvFile([
    HEADER,
    ...counted.entries.map((entry) => row(entry, '')),
    ...undated.entries.map((entry) => row(entry, UNDATED)),
    ...otherSupplier.entries.map((entry) => row(entry, OTHER_SUPPLIER)),
    [],
    ...figures,
  ]);
}

export function vatSummaryFileName(period: VatPeriod): string {
  return `invoo-dph-${vatPeriodKey(period)}.csv`;
}
