import type { ComponentProps } from 'react';
import { formatCzechDate } from '../../domain/dates';
import type { IncomeEntry, IncomeSummary } from '../../domain/incomeSummary';
import { lumpSum, type LumpSumRate } from '../../domain/lumpSum';
import { formatCzk } from '../../domain/money';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { documentCount } from '../czechPlural';
import {
  INCOME_ALL_SUPPLIERS,
  INCOME_NOTE,
  INCOME_REFUNDS,
  INCOME_UNSAVED_PROFILE,
  LUMP_SUM_ACTIVITY,
} from '../incomeText';
import { undatedAdvice } from '../undatedAdvice';
import { InvoiceTable, type InvoiceColumn } from './InvoiceTable';
import { SupplierLine } from './SupplierLine';

const PAID: InvoiceColumn<IncomeEntry> = {
  label: 'Zaplaceno',
  className: 'yearly__date yearly__paid',
  cell: ({ invoice }) => formatCzechDate(invoice.paidAt ?? '') || '–',
};

const ISSUED: InvoiceColumn<IncomeEntry> = {
  label: 'Vystaveno',
  className: 'yearly__date yearly__issued',
  cell: ({ invoice }) => formatCzechDate(invoice.issueDate),
};

function columns(amountLabel: string, showPaid = true): ComponentProps<typeof InvoiceTable<IncomeEntry>>['columns'] {
  const amount: InvoiceColumn<IncomeEntry> = {
    label: amountLabel,
    className: 'yearly__amount',
    num: true,
    cell: ({ cents }) => formatCzk(cents),
  };
  return [...(showPaid ? [PAID] : []), 'number', ISSUED, 'customer', amount];
}

interface IncomeReportProps {
  summary: IncomeSummary;
  rate: LumpSumRate;
  profile: SupplierProfile | null;
  /** False when `profile` is only taken from the newest invoice. */
  profileSaved: boolean;
  today: string;
}

/** The year's income as it is shown and printed: the figures, the invoices and what was left out. */
export function IncomeReport({ summary, rate, profile, profileSaved, today }: IncomeReportProps) {
  const { year, counted, undated, otherSupplier } = summary;
  const result = lumpSum(counted.cents, rate, year);
  return (
    <div className="yearly__report income-report">
      <h2 className="card__title">Příjmy přijaté v roce {year}</h2>
      <SupplierLine profile={profile} today={today} />
      {summary.allSuppliers && <p>{INCOME_ALL_SUPPLIERS}</p>}
      {!summary.allSuppliers && !profileSaved && <p>{INCOME_UNSAVED_PROFILE}</p>}
      <dl className="income-report__figures">
        <div>
          <dt>Příjmy ({documentCount(counted.entries.map(({ invoice }) => invoice))})</dt>
          <dd>{formatCzk(counted.cents)}</dd>
        </div>
        {result && (
          <>
            <div>
              <dt>
                Výdaje paušálem {rate} %: {LUMP_SUM_ACTIVITY[rate]}
              </dt>
              <dd>{formatCzk(result.cents)}</dd>
            </div>
            <div>
              <dt>Odhad základu daně (příjmy minus paušál)</dt>
              <dd>{formatCzk(result.taxBaseCents)}</dd>
            </div>
          </>
        )}
      </dl>
      {result?.capped && (
        <p>
          Výdaje jsou na stropu {formatCzk(result.capCents)} pro rok {year}.
        </p>
      )}
      {!result && <p>Stropy paušálu pro rok {year} Invoo nemá ověřené, výdaje ani základ daně proto nepočítá.</p>}
      {result && counted.cents < 0 && <p>{INCOME_REFUNDS}</p>}
      {counted.entries.length > 0 ? (
        <InvoiceTable
          titleId="is-counted"
          title="Započtené faktury"
          entries={counted.entries}
          columns={columns('Započtený příjem')}
        />
      ) : (
        <p>V roce {year} není žádná faktura s datem úhrady.</p>
      )}
      {undated.entries.length > 0 && (
        <>
          <InvoiceTable
            titleId="is-undated"
            title="Zaplacené bez data úhrady (nezapočteno)"
            entries={undated.entries}
            columns={columns('Nezapočteno', false)}
          />
          <p>
            Celkem bez data úhrady: {formatCzk(undated.cents)}. {undatedAdvice(undated.entries)}
          </p>
        </>
      )}
      {otherSupplier.entries.length > 0 && (
        <>
          <InvoiceTable
            titleId="is-other"
            title="Faktury s jiným IČO dodavatele (nezapočteno)"
            entries={otherSupplier.entries}
            columns={columns('Nezapočteno')}
          />
          <p>Celkem s jiným IČO dodavatele: {formatCzk(otherSupplier.cents)}.</p>
        </>
      )}
      <p className="yearly__note">{INCOME_NOTE}</p>
    </div>
  );
}
