import type { CSSProperties } from 'react';
import type { Invoice } from '../../domain/invoice';
import type { InvoiceStatus } from '../../domain/invoiceStatus';
import { invoiceStats } from '../../domain/invoiceStats';
import { formatCzkRound } from '../../domain/money';
import { savedProfile } from '../../domain/supplierProfile';
import { czechPlural, INVOICES, type PluralForms } from '../czechPlural';
import { useStore } from '../StoreProvider';
import { STATUS_LABEL } from '../texts';
import { IncomeSummary } from './IncomeSummary';
import { PaymentStats } from './PaymentStats';
import { VatSummary } from './VatSummary';
import { VatTurnover } from './VatTurnover';
import './statsPanel.css';

const MONTH = new Intl.DateTimeFormat('cs-CZ', { month: 'short' });
const TOP_CUSTOMERS = 5;
const ON_INVOICES: PluralForms = ['faktuře', 'fakturách', 'fakturách'];
/** From the top of a bar down: what is late sits above what has been paid. */
const STATES: InvoiceStatus[] = ['overdue', 'pending', 'paid'];
/** With the states of credit notes, which only some data has; a refund to come is negative and draws no bar. */
const ALL_STATES: InvoiceStatus[] = ['credited', ...STATES, 'refund'];

function monthLabel(month: string): string {
  const [y = 0, m = 1] = month.split('-').map(Number);
  return MONTH.format(new Date(y, m - 1, 1));
}

/** The year in money: the last 12 months by state, the VAT limit, the best customers and how they pay. */
export function StatsPanel({ invoices, today }: { invoices: Invoice[]; today: string }) {
  const { data } = useStore();
  if (invoices.length === 0) return null;
  const stats = invoiceStats(invoices, today);
  const highest = Math.max(1, ...stats.months.map((m) => m.cents));
  const top = stats.months.map((m) => m.cents).lastIndexOf(highest);
  const best = Math.max(1, stats.customers[0]?.cents ?? 1);
  const profile = savedProfile(data);
  const credited = stats.months.some((m) => m.byStatus.credited > 0);
  const legend: InvoiceStatus[] = [...STATES].reverse();
  if (credited) legend.push('credited');

  return (
    <>
      <section className="overview stats-panel" aria-labelledby="stats-title">
        <div className="overview__in">
          <div className="overview__head">
            <div>
              <h2 id="stats-title">Rok {today.slice(0, 4)}</h2>
              <p className="overview__sum">{formatCzkRound(stats.yearCents)}</p>
              <p className="overview__year">
                {stats.yearCount === 0
                  ? 'letos zatím žádná faktura'
                  : `vystaveno na ${czechPlural(stats.yearCount, ON_INVOICES)}`}
              </p>
            </div>
            <ul className="legend" aria-label="Barvy grafu">
              {legend.map((state) => (
                <li key={state}>
                  <i className={`s-${state}`} aria-hidden="true" />
                  {STATUS_LABEL[state]}
                </li>
              ))}
            </ul>
          </div>
          {/* The list has this as its name, with more words; a screen reader would hear it twice. */}
          <p className="months__caption" aria-hidden="true">
            Posledních 12 měsíců
          </p>
          <ol className="months" aria-label="Fakturováno za posledních 12 měsíců">
            {stats.months.map((m, index) => (
              <li key={m.month} className={index === top ? 'is-top' : undefined}>
                <span className="months__label">{monthLabel(m.month)}</span>
                <span className="months__plot" aria-hidden="true">
                  <span className="months__bar" style={{ '--share': Math.max(0, m.cents / highest) } as CSSProperties}>
                    {ALL_STATES.map((state) =>
                      m.byStatus[state] > 0 ? (
                        <i key={state} className={`s-${state}`} style={{ flexGrow: m.byStatus[state] }} />
                      ) : null,
                    )}
                  </span>
                </span>
                <span className="months__sum">{formatCzkRound(m.cents)}</span>
                {ALL_STATES.map((state) =>
                  m.byStatus[state] === 0 ? null : (
                    <span key={state} className="visually-hidden">
                      {STATUS_LABEL[state]}: {formatCzkRound(m.byStatus[state])}
                    </span>
                  ),
                )}
              </li>
            ))}
          </ol>
          <div className="overview__grid">
            <VatTurnover invoices={invoices} profile={profile} today={today} />
            <div className="overview__customers">
              <h3>Největší odběratelé</h3>
              <ul className="ranks">
                {stats.customers.slice(0, TOP_CUSTOMERS).map((c) => (
                  <li key={c.key}>
                    <span className="ranks__name">{c.name || 'Bez názvu'}</span>
                    <span className="num">
                      {formatCzkRound(c.cents)}, {czechPlural(c.count, INVOICES)}
                    </span>
                    <span className="ranks__bar" aria-hidden="true">
                      <i style={{ width: `${Math.max(0, (c.cents / best) * 100)}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <PaymentStats invoices={invoices} />
          </div>
        </div>
      </section>
      <VatSummary invoices={invoices} profile={profile} profileSaved={data.supplier !== null} />
      <IncomeSummary invoices={invoices} profile={profile} profileSaved={data.supplier !== null} today={today} />
    </>
  );
}
