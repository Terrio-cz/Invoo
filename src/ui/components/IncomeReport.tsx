import { formatCzechDate } from '../../domain/dates';
import type { IncomeEntry, IncomeSummary } from '../../domain/incomeSummary';
import { lumpSum, type LumpSumRate } from '../../domain/lumpSum';
import { formatCzk } from '../../domain/money';
import { hasOwnIco } from '../../domain/ownSupplier';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { documentCount } from '../czechPlural';
import { toHash } from '../router';
import {
  INCOME_ALL_SUPPLIERS,
  INCOME_NOTE,
  INCOME_REFUNDS,
  INCOME_UNSAVED_PROFILE,
  LUMP_SUM_ACTIVITY,
} from '../incomeText';
import { undatedAdvice } from '../undatedAdvice';

interface TableProps {
  titleId: string;
  title: string;
  entries: IncomeEntry[];
  amountLabel: string;
  showPaid?: boolean;
}

function Table({ titleId, title, entries, amountLabel, showPaid = true }: TableProps) {
  return (
    // Focusable so that a keyboard can scroll a table wider than a phone.
    <div className="yearly__scroll" role="region" aria-labelledby={titleId} tabIndex={0}>
      <h3 className="yearly__subtitle" id={titleId}>
        {title}
      </h3>
      {/* Explicit roles: the narrow layout changes `display`, which drops the implicit table semantics. */}
      <table role="table">
        <thead role="rowgroup">
          <tr role="row">
            {showPaid && (
              <th scope="col" role="columnheader">
                Zaplaceno
              </th>
            )}
            <th scope="col" role="columnheader">
              Faktura
            </th>
            <th scope="col" role="columnheader">
              Vystaveno
            </th>
            <th scope="col" role="columnheader">
              Odběratel
            </th>
            <th scope="col" role="columnheader" className="num">
              {amountLabel}
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {entries.map(({ invoice, cents }) => (
            <tr key={invoice.id} role="row">
              {showPaid && (
                <td role="cell" className="yearly__date yearly__paid">
                  {formatCzechDate(invoice.paidAt ?? '') || '–'}
                </td>
              )}
              <td role="cell" className="yearly__number">
                {invoice.creditOf ? 'Dobropis ' : null}
                <a href={toHash({ name: 'faktura', id: invoice.id })}>{invoice.number}</a>
              </td>
              <td role="cell" className="yearly__date yearly__issued">
                {formatCzechDate(invoice.issueDate)}
              </td>
              <td role="cell" className="yearly__customer">
                {invoice.customer.name}
              </td>
              <td role="cell" className="num yearly__amount">
                {formatCzk(cents)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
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
  const supplier = [profile?.party.name, profile && hasOwnIco(profile.party.ico) && `IČO ${profile.party.ico}`]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="yearly__report income-report">
      <h2 className="card__title">Příjmy přijaté v roce {year}</h2>
      <p>
        {supplier && `${supplier} · `}Stav k {formatCzechDate(today)}
      </p>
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
        <Table
          titleId="is-counted"
          title="Započtené faktury"
          entries={counted.entries}
          amountLabel="Započtený příjem"
        />
      ) : (
        <p>V roce {year} není žádná faktura s datem úhrady.</p>
      )}
      {undated.entries.length > 0 && (
        <>
          <Table
            titleId="is-undated"
            title="Zaplacené bez data úhrady (nezapočteno)"
            entries={undated.entries}
            amountLabel="Nezapočteno"
            showPaid={false}
          />
          <p>
            Celkem bez data úhrady: {formatCzk(undated.cents)}. {undatedAdvice(undated.entries)}
          </p>
        </>
      )}
      {otherSupplier.entries.length > 0 && (
        <>
          <Table
            titleId="is-other"
            title="Faktury s jiným IČO dodavatele (nezapočteno)"
            entries={otherSupplier.entries}
            amountLabel="Nezapočteno"
          />
          <p>Celkem s jiným IČO dodavatele: {formatCzk(otherSupplier.cents)}.</p>
        </>
      )}
      <p className="yearly__note">{INCOME_NOTE}</p>
    </div>
  );
}
