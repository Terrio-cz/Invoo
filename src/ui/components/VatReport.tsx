import { formatCzechDate } from '../../domain/dates';
import { formatCzk } from '../../domain/money';
import { hasOwnIco } from '../../domain/ownSupplier';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { vatPeriodDate, type VatEntry, type VatGroup, type VatSummary } from '../../domain/vatSummary';
import { toHash } from '../router';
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

// Focusable wrappers so that a keyboard can scroll a table wider than a phone, and explicit table roles because the
// narrow layout changes `display`, which drops the implicit table semantics.

function RateTable({ group }: { group: VatGroup }) {
  return (
    <div className="yearly__scroll" role="region" aria-labelledby="vs-rates" tabIndex={0}>
      <h3 className="yearly__subtitle" id="vs-rates">
        Součty podle sazeb
      </h3>
      <table role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">
              Sazba
            </th>
            <th scope="col" role="columnheader" className="num">
              Základ
            </th>
            <th scope="col" role="columnheader" className="num">
              DPH
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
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
        </tbody>
      </table>
    </div>
  );
}

function InvoiceTable({ titleId, title, entries }: { titleId: string; title: string; entries: VatEntry[] }) {
  return (
    <div className="yearly__scroll" role="region" aria-labelledby={titleId} tabIndex={0}>
      <h3 className="yearly__subtitle" id={titleId}>
        {title}
      </h3>
      <table role="table">
        <thead role="rowgroup">
          <tr role="row">
            <th scope="col" role="columnheader">
              DUZP
            </th>
            <th scope="col" role="columnheader">
              Faktura
            </th>
            <th scope="col" role="columnheader">
              Odběratel
            </th>
            <th scope="col" role="columnheader" className="num">
              Základ
            </th>
            <th scope="col" role="columnheader" className="num">
              DPH
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          {entries.map(({ invoice, totals, baseCents }) => (
            <tr key={invoice.id} role="row">
              <td role="cell" className="yearly__date">
                {formatCzechDate(vatPeriodDate(invoice)) || '–'}
              </td>
              <td role="cell" className="yearly__number">
                {invoice.creditOf ? 'Dobropis ' : null}
                <a href={toHash({ name: 'faktura', id: invoice.id })}>{invoice.number}</a>
              </td>
              <td role="cell" className="yearly__customer">
                {invoice.customer.name}
              </td>
              <td role="cell" className="num yearly__base">
                {formatCzk(baseCents)}
              </td>
              <td role="cell" className="num yearly__vat">
                {formatCzk(totals.vatCents)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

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
  const supplier = [profile?.party.name, profile && hasOwnIco(profile.party.ico) && `IČO ${profile.party.ico}`]
    .filter(Boolean)
    .join(', ');
  const hasCredit = [counted, undated, otherSupplier].some((group) =>
    group.entries.some(({ invoice }) => invoice.creditOf),
  );

  return (
    <div className="yearly__report">
      <h2 className="card__title">{vatSummaryTitle(period)}</h2>
      <p>
        {supplier && `${supplier} · `}Stav k {formatCzechDate(today)}
      </p>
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
          <InvoiceTable titleId="vs-counted" title="Započtené faktury" entries={counted.entries} />
        </>
      ) : (
        <p>Za {vatPeriodLabel(period)} se nepočítá žádná faktura.</p>
      )}
      {undated.entries.length > 0 && (
        <>
          <InvoiceTable titleId="vs-undated" title="Faktury bez DUZP (nezapočteno)" entries={undated.entries} />
          <p>Celkem bez DUZP: {sums(undated)}. Datum doplníš úpravou faktury.</p>
        </>
      )}
      {otherSupplier.entries.length > 0 && (
        <>
          <InvoiceTable
            titleId="vs-other"
            title="Faktury s jiným IČO dodavatele (nezapočteno)"
            entries={otherSupplier.entries}
          />
          <p>Celkem s jiným IČO dodavatele: {sums(otherSupplier)}.</p>
        </>
      )}
      {nonPayerCount > 0 && <p>{nonPayerText(nonPayerCount)}</p>}
      <p className="yearly__note">{VAT_NOTE}</p>
    </div>
  );
}
