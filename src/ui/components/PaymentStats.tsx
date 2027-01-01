import type { Invoice } from '../../domain/invoice';
import { paymentStats } from '../../domain/paymentStats';
import { CUSTOMERS, czechPlural, DAYS, type PluralForms } from '../czechPlural';

const DECIMAL = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 1 });
const PERCENT = new Intl.NumberFormat('cs-CZ', { style: 'percent', maximumFractionDigits: 1 });
const TOP_LATE = 5;
const UNPAID: PluralForms = ['nezaplacená faktura', 'nezaplacené faktury', 'nezaplacených faktur'];
const UNDATED: PluralForms = [
  'zaplacená faktura bez data úhrady nebo vystavení',
  'zaplacené faktury bez data úhrady nebo vystavení',
  'zaplacených faktur bez data úhrady nebo vystavení',
];

function formatDays(days: number): string {
  const rounded = Math.round(days * 10) / 10;
  return Number.isInteger(rounded) ? czechPlural(rounded, DAYS) : `${DECIMAL.format(rounded)} dne`;
}

/** How long customers take to pay, by each invoice's payment date: the day it was marked paid unless corrected. */
export function PaymentStats({ invoices }: { invoices: Invoice[] }) {
  const stats = paymentStats(invoices);
  const leftOut = [
    stats.unpaidCount > 0 && czechPlural(stats.unpaidCount, UNPAID),
    stats.undatedCount > 0 && czechPlural(stats.undatedCount, UNDATED),
  ].filter(Boolean);
  const moreLate = stats.latePayers.length - TOP_LATE;

  return (
    <div className="payment-stats">
      <h3>Jak odběratelé platí</h3>
      {stats.averageDays === null ? (
        <p>Zatím tu není zaplacená faktura s datem vystavení i úhrady, ze které by šlo počítat.</p>
      ) : (
        <>
          <p>
            Průměrná doba od vystavení do úhrady: <strong>{formatDays(stats.averageDays)}</strong>. Po splatnosti:{' '}
            {stats.lateCount} z {stats.paidCount} {stats.paidCount === 1 ? 'zaplacené faktury' : 'zaplacených faktur'}.
          </p>
          {stats.latePayers.length === 0 ? (
            <p>Všechny započítané platby přišly včas.</p>
          ) : (
            <>
              <h4>Kdo platí pozdě</h4>
              <ul className="payment-stats__late">
                {stats.latePayers.slice(0, TOP_LATE).map((c) => (
                  <li key={c.key}>
                    <span className="payment-stats__name">{c.name || 'Bez názvu'}</span>
                    <span>
                      {c.lateCount} z {c.paidCount} po splatnosti, zpoždění v průměru{' '}
                      {formatDays(c.averageDaysLate ?? 0)}
                    </span>
                  </li>
                ))}
              </ul>
              {moreLate > 0 && <p>A ještě {czechPlural(moreLate, CUSTOMERS)} v tabulce níže.</p>}
            </>
          )}
          {/* Focusable so that a keyboard can scroll the table on a narrow screen. */}
          <div className="payment-stats__scroll" role="region" aria-labelledby="payment-stats-caption" tabIndex={0}>
            <table role="table">
              <caption id="payment-stats-caption">Platby podle odběratelů</caption>
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">
                    Odběratel
                  </th>
                  <th scope="col" role="columnheader" className="num">
                    Zaplacené faktury
                  </th>
                  <th scope="col" role="columnheader" className="num">
                    Průměrná doba úhrady
                  </th>
                  <th scope="col" role="columnheader" className="num">
                    Po splatnosti
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {stats.customers.map((c) => (
                  <tr key={c.key} role="row">
                    <th scope="row" role="rowheader">
                      {c.name || 'Bez názvu'}
                    </th>
                    <td role="cell" className="num">
                      {c.paidCount}
                    </td>
                    <td role="cell" className="num">
                      {formatDays(c.averageDays)}
                    </td>
                    <td role="cell" className="num">
                      {PERCENT.format(c.lateCount / c.paidCount)} ({c.lateCount} z {c.paidCount})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="payment-stats__note">
        {leftOut.length > 0 && `Mimo výpočet: ${leftOut.join(', ')}. `}
        Datem úhrady je den, kdy byla faktura označena jako zaplacená; v detailu faktury ho můžeš opravit.
      </p>
    </div>
  );
}
