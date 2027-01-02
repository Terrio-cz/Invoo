import { useMemo, useRef, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { addDays } from '../../domain/dates';
import type { Invoice } from '../../domain/invoice';
import { sortInvoices } from '../../domain/invoiceSort';
import { daysToDue } from '../../domain/invoiceStatus';
import { formatCzk, formatCzkRound } from '../../domain/money';
import { czechPlural, DAYS, INVOICES } from '../czechPlural';
import { toHash } from '../router';
import { dayShort, dayText } from '../sayText';
import { dueLabel } from '../texts';
import { useTone, type Tone } from '../useTone';
import { Clouds } from './Clouds';
import { Eyes } from './Eyes';
import { IconCheck } from './Icons';
import type { InvoiceBrowserRow } from './InvoiceBrowser';
import { Plane } from './Plane';

const LATE_SHOWN = 3;
const FLIGHTS_SHOWN = 8;
const LANES = 4;
const WEEK = 7;
const DATES_ON_AXIS = 5;
/** The share of the sky one plane with its label takes, for keeping them apart. */
const ROOM = 0.66;
/** Amounts longer than "99 999 Kč" need a wider label, and then each plane has its height to itself. */
const AMOUNT_FITS = 10;
const ROOM_WIDE = 1.01;

interface Placed extends InvoiceBrowserRow {
  days: number;
  x: number;
  lane: number;
}

/** Planes by the day they are due: the nearer, the more to the left. One that would cover another flies higher. */
function place(rows: InvoiceBrowserRow[], today: string, room: number): { flights: Placed[]; span: number } {
  const days = rows.map((row) => daysToDue(row.invoice, today));
  const span = Math.max(2 * WEEK, ...days);
  const free: number[] = Array.from({ length: LANES }, () => -1);
  const flights: Placed[] = [];
  rows.forEach((row, index) => {
    const x = (days[index] ?? 0) / span;
    const lane = free.findIndex((end) => end <= x);
    if (lane === -1) return;
    free[lane] = x + room;
    flights.push({ ...row, days: days[index] ?? 0, x, lane });
  });
  return { flights, span };
}

function summarise(rows: readonly InvoiceBrowserRow[], today: string) {
  // The nearest due date first, an invoice without one last.
  const byDue = sortInvoices(rows, { key: 'dueDate', direction: 'asc' });
  const overdue = byDue.filter((row) => row.status === 'overdue');
  const pending = byDue.filter((row) => row.status === 'pending');
  const sum = (list: InvoiceBrowserRow[]) => list.reduce((s, row) => s + row.owed, 0);
  // Money the user still has to give back; the total of a credit note is negative.
  const refundSum = rows.reduce((s, row) => (row.status === 'refund' ? s - row.total : s), 0);
  const credited = rows.some((row) => row.status === 'credited');
  const shown = pending.filter((row) => row.invoice.dueDate).slice(0, FLIGHTS_SHOWN);
  const wide = shown.some((row) => formatCzkRound(row.owed).length > AMOUNT_FITS);
  const { flights, span } = place(shown, today, wide ? ROOM_WIDE : ROOM);
  // A date far ahead stretches the axis over years: the dates on it stay few enough to be read.
  const step = WEEK * Math.ceil(span / WEEK / (wide ? DATES_ON_AXIS - 2 : DATES_ON_AXIS));
  const ticks = Array.from({ length: Math.floor(span / step) }, (_, index) => (index + 1) * step);
  return {
    overdue,
    pending,
    overdueSum: sum(overdue),
    pendingSum: sum(pending),
    refundSum,
    credited,
    flights,
    span,
    ticks,
    wide,
  };
}

/** The sum of the headline; its length lets the stylesheet shrink one too long for the line. */
function HeadlineSum({ cents }: { cents: number }) {
  const text = formatCzkRound(cents);
  return (
    <span className="money" style={{ '--len': text.length } as CSSProperties}>
      {text}
    </span>
  );
}

interface SkyBoardProps {
  rows: readonly InvoiceBrowserRow[];
  today: string;
  onPaid: (invoice: Invoice) => void;
}

/** The first thing the overview says: how much is on its way, when it should land and what is late. */
export function SkyBoard({ rows, today, onPaid }: SkyBoardProps) {
  const { overdue, pending, overdueSum, pendingSum, refundSum, credited, flights, span, ticks, wide } = useMemo(
    () => summarise(rows, today),
    [rows, today],
  );
  const tone: Tone = rows.length === 0 ? 'pending' : overdue.length ? 'overdue' : pending.length ? 'pending' : 'paid';
  useTone(tone);
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const more = pending.length - flights.length;
  const next = pending[0];
  const nearest = next?.invoice.dueDate
    ? `${formatCzkRound(next.owed)} od ${next.invoice.customer.name}, ${dayText(next.invoice.dueDate)}`
    : null;

  // The card of a paid invoice leaves with its button: focus goes to the next late one, else to the heading.
  const paid = (invoice: Invoice, button: HTMLButtonElement, index: number) => {
    flushSync(() => onPaid(invoice));
    if (button.isConnected) return;
    const late = section.current?.querySelectorAll<HTMLElement>('.late__name')[index];
    (late ?? heading.current)?.focus();
  };

  return (
    <section
      className={`board board--${rows.length === 0 ? 'empty' : tone}${flights.length > 0 ? ' board--flights' : ''}`}
      aria-label="Souhrn"
      ref={section}
    >
      <div className="container board__in">
        <header className="board__say">
          <h1 ref={heading} tabIndex={-1}>
            {rows.length === 0 ? (
              'Zatím je tu klid'
            ) : tone === 'overdue' ? (
              <>
                <HeadlineSum cents={overdueSum} /> už mělo přijít
              </>
            ) : tone === 'pending' ? (
              <>
                Na cestě je <HeadlineSum cents={pendingSum} />
              </>
            ) : refundSum > 0 || credited ? (
              'Nic nečeká'
            ) : (
              'Všechno je zaplacené'
            )}
          </h1>
          <p>
            {rows.length === 0
              ? 'Napiš jednu větu a máš první fakturu. Od té chvíle ti Invoo pohlídá, jestli za ni přišly peníze.'
              : tone === 'overdue'
                ? pending.length > 0
                  ? `Na cestě je dalších ${formatCzkRound(pendingSum)}. Nejdřív má přistát ${nearest ?? 'platba bez data'}.`
                  : 'Nic dalšího teď na cestě není.'
                : tone === 'pending'
                  ? nearest
                    ? `Nejdřív má přistát ${nearest}.`
                    : 'Faktury nemají datum splatnosti.'
                  : refundSum > 0
                    ? `Zákazníkům ještě vrať ${formatCzkRound(refundSum)}.`
                    : credited
                      ? 'Nic se nezpozdilo. Hlídám dál.'
                      : 'Nic nečeká a nic se nezpozdilo. Hlídám dál.'}
          </p>
        </header>

        {rows.length === 0 ? (
          <div className="board__start">
            <a className="btn btn--primary btn--lg" href={toHash({ name: 'nova' })}>
              Vystavit první fakturu
            </a>
            <a className="btn btn--light btn--lg" href={toHash({ name: 'nastaveni' })}>
              Vyplnit moje údaje
            </a>
          </div>
        ) : null}

        {overdue.length > 0 ? (
          <ul className="late" aria-label="Po splatnosti">
            {overdue.slice(0, LATE_SHOWN).map(({ invoice, owed }, index) => (
              <li key={invoice.id} className="late__card">
                <a className="late__name" href={toHash({ name: 'faktura', id: invoice.id })}>
                  {invoice.customer.name}
                </a>
                <span className="money">{formatCzk(owed)}</span>
                <p>
                  <strong>{dueLabel(invoice, today)}</strong>
                  {invoice.remindedAt ? `, připomenuto ${dayText(invoice.remindedAt)}` : ''}
                </p>
                <div className="late__actions">
                  <a
                    className="btn btn--dark btn--sm"
                    href={toHash({ name: 'faktura', id: invoice.id })}
                    aria-label={`Připomenout fakturu ${invoice.number}`}
                  >
                    Připomenout
                  </a>
                  <button
                    type="button"
                    className="btn btn--light btn--sm"
                    onClick={(event) => paid(invoice, event.currentTarget, index)}
                    aria-label={`Zaplaceno, faktura ${invoice.number}`}
                  >
                    <IconCheck size={18} />
                    Zaplaceno
                  </button>
                </div>
              </li>
            ))}
            {overdue.length > LATE_SHOWN ? (
              <li className="late__more">
                A další: {czechPlural(overdue.length - LATE_SHOWN, INVOICES)} v seznamu níže.
              </li>
            ) : null}
          </ul>
        ) : null}

        {flights.length > 0 ? (
          <div
            className={wide ? 'flights flights--wide' : 'flights'}
            style={{ '--lanes': Math.max(...flights.map(({ lane }) => lane)) + 1 } as CSSProperties}
          >
            <div className="flights__drops" aria-hidden="true">
              {flights.map(({ invoice, x, lane }) => (
                <i key={invoice.id} style={{ '--x': x, '--lane': lane } as CSSProperties} />
              ))}
            </div>
            <ul aria-label="Na cestě">
              {flights.map(({ invoice, owed, days, x, lane }, index) => (
                <li
                  key={invoice.id}
                  className="flight"
                  style={{ '--x': x, '--lane': lane, '--i': index } as CSSProperties}
                >
                  <a href={toHash({ name: 'faktura', id: invoice.id })}>
                    <span className="flight__track" aria-hidden="true">
                      <Plane size={74} />
                    </span>
                    <strong className="money">{formatCzkRound(owed)}</strong>
                    <span className="flight__name">{invoice.customer.name}</span>
                    <span className="flight__due">{days === 0 ? 'dnes' : `za ${czechPlural(days, DAYS)}`}</span>
                  </a>
                </li>
              ))}
            </ul>
            <div className="flights__axis" aria-hidden="true">
              <span className="flights__today">dnes</span>
              {ticks.map((day) => (
                <span key={day} style={{ '--x': day / span } as CSSProperties}>
                  {dayShort(addDays(today, day))}
                </span>
              ))}
            </div>
            {more > 0 ? <p className="flights__more">A další: {czechPlural(more, INVOICES)} v seznamu níže.</p> : null}
          </div>
        ) : null}
      </div>
      <span className="board__sun" aria-hidden="true" />
      <Clouds>
        <span className="board__eyes">
          <Eyes size={96} mood={tone === 'paid' ? 'happy' : 'follow'} blink />
        </span>
      </Clouds>
    </section>
  );
}
