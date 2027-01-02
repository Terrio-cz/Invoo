import type { ComponentProps } from 'react';
import { formatCzechDate } from '../../domain/dates';
import { formatCzk } from '../../domain/money';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { vatPeriodDate, type VatEntry, type VatGroup, type VatSummary } from '../../domain/vatSummary';
import { INCOME_ALL_SUPPLIERS, INCOME_UNSAVED_PROFILE } from '../incomeText';
import {
  nonPayerText,
  VAT_CREDIT_NOTE,
  VAT_NOTE,
  vatPeriodLabel,
  vatRoundingText,
  vatRowLabel,
  vatSummaryTitle,
} from '../vatSummaryText';
import { InvoiceTable } from './InvoiceTable';
import { SupplierLine } from './SupplierLine';
import { YearlyTable } from './YearlyTable';

function RateTable({ group }: { group: VatGroup }) {
  return (
    <YearlyTable
      titleId="vs-rates"
      title="Součty podle sazeb"
      columns={[{ label: 'Sazba' }, { label: 'Základ', num: true }, { label: 'DPH', num: true }]}
    >
      {group.rows.map(({ treatment, baseCents, vatCents }) => (
        <tr key={treatment} role="row">
          <td role="cell" className="yearly__label">
            {vatRowLabel(treatment)}
          </td>
          <td role="cell" className="num yearly__base">
            {formatCzk(baseCents)}
          </td>
          <td role="cell" className="num yearly__vat">
            {vatCents === null ? '–' : formatCzk(vatCents)}
          </td>
        </tr>
      ))}
      <tr role="row" className="yearly__total">
        <td role="cell" className="yearly__label">
          Celkem
        </td>
        <td role="cell" className="num yearly__base">
          {formatCzk(group.baseCents)}
        </td>
        <td role="cell" className="num yearly__vat">
          {formatCzk(group.vatCents)}
        </td>
      </tr>
    </YearlyTable>
  );
}

const COLUMNS: ComponentProps<typeof InvoiceTable<VatEntry>>['columns'] = [
  {
    label: 'DUZP',
    className: 'yearly__date yearly__duzp',
    cell: ({ invoice }) => formatCzechDate(vatPeriodDate(invoice)) || '–',
  },
  'number',
  'customer',
  { label: 'Základ', className: 'yearly__base', num: true, cell: ({ baseCents }) => formatCzk(baseCents) },
  { label: 'DPH', className: 'yearly__vat', num: true, cell: ({ totals }) => formatCzk(totals.vatCents) },
];

const sums = ({ baseCents, vatCents }: VatGroup) => `základ ${formatCzk(baseCents)}, DPH ${formatCzk(vatCents)}`;

interface VatReportProps {
  summary: VatSummary;
  profile: SupplierProfile | null;
  /** False when `profile` is only taken from the newest invoice. */
  profileSaved: boolean;
  today: string;
}

/** The period's output VAT as it is shown and printed: the figures, the invoices and what was left out. */
export function VatReport({ summary, profile, profileSaved, today }: VatReportProps) {
  const { period, range, counted, undated, otherSupplier, nonPayerCount } = summary;
  const hasCredit = [counted, undated, otherSupplier].some((group) =>
    group.entries.some(({ invoice }) => invoice.creditOf),
  );

  return (
    <div className="yearly__report">
      <h2 className="card__title">{vatSummaryTitle(period)}</h2>
      <SupplierLine profile={profile} today={today} />
      <p>
        Podle DUZP od {formatCzechDate(range.from)} do {formatCzechDate(range.to)}
      </p>
      {hasCredit && <p>{VAT_CREDIT_NOTE}</p>}
      {/* Plain paragraphs: a .notice is not printed. */}
      {summary.allSuppliers && <p>{INCOME_ALL_SUPPLIERS}</p>}
      {!summary.allSuppliers && !profileSaved && <p>{INCOME_UNSAVED_PROFILE}</p>}
      {counted.entries.length > 0 ? (
        <>
          <RateTable group={counted} />
          {counted.roundingCents !== 0 && <p>{vatRoundingText(counted.roundingCents)}</p>}
          <InvoiceTable titleId="vs-counted" title="Započtené faktury" entries={counted.entries} columns={COLUMNS} />
        </>
      ) : (
        <p>Za {vatPeriodLabel(period)} se nepočítá žádná faktura.</p>
      )}
      {undated.entries.length > 0 && (
        <>
          <InvoiceTable
            titleId="vs-undated"
            title="Faktury bez DUZP (nezapočteno)"
            entries={undated.entries}
            columns={COLUMNS}
          />
          <p>Celkem bez DUZP: {sums(undated)}. Datum doplníš úpravou faktury.</p>
        </>
      )}
      {otherSupplier.entries.length > 0 && (
        <>
          <InvoiceTable
            titleId="vs-other"
            title="Faktury s jiným IČO dodavatele (nezapočteno)"
            entries={otherSupplier.entries}
            columns={COLUMNS}
          />
          <p>Celkem s jiným IČO dodavatele: {sums(otherSupplier)}.</p>
        </>
      )}
      {nonPayerCount > 0 && <p>{nonPayerText(nonPayerCount)}</p>}
      <p className="yearly__note">{VAT_NOTE}</p>
    </div>
  );
}
