import { diffDays } from '../../domain/dates';
import type { Invoice } from '../../domain/invoice';
import { getStatus } from '../../domain/invoiceStatus';
import { dayText } from '../sayText';

type Point = readonly [number, number];
const A: Point = [26, 118];
const B: Point = [200, -62];
const C: Point = [374, 118];
const mix = (p: Point, q: Point, t: number): Point => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
const at = ([x, y]: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;
/** Which way the drawn plane points by itself, in degrees. */
const NOSE = 26;

/** How far the invoice has come between being issued and its due date. A picture: the words beside it say the same. */
export function FlightPath({ invoice, today }: { invoice: Invoice; today: string }) {
  const status = getStatus(invoice, today);
  const whole = Math.max(1, diffDays(invoice.issueDate, invoice.dueDate) || 1);
  const flown = Math.max(0, diffDays(invoice.issueDate, today) || 0);
  const waiting = !invoice.paid && invoice.sentAt === null && status !== 'overdue';
  const t = invoice.paid || status === 'overdue' ? 1 : waiting ? 0 : Math.min(0.94, Math.max(0.06, flown / whole));
  const p = mix(A, B, t);
  const q = mix(B, C, t);
  const here = mix(p, q, t);
  // On the ground the plane lies level; in the air it follows the path.
  const lean = invoice.paid || waiting ? -4 : Math.min(30, (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI);

  return (
    <div className={`path path--${status}`} aria-hidden="true">
      <svg viewBox="0 0 400 136">
        <path className="path__rest" d={`M${at(A)}Q${at(B)} ${at(C)}`} />
        {t > 0 ? <path className="path__flown" d={`M${at(A)}Q${at(p)} ${at(here)}`} /> : null}
        <circle className="path__end" cx={A[0]} cy={A[1]} r="5" />
        <circle className="path__end path__end--due" cx={C[0]} cy={C[1]} r="5" />
        <g transform={`translate(${at(here)}) rotate(${(lean + NOSE).toFixed(1)}) scale(.62) translate(-52 -30)`}>
          <path fill="#8fa9c0" d="M100 0 21.3 36.7 30.4 30.3z" />
          <path fill="#a9c0d4" d="M100 0 99.3 1.3 25 40.7 30.4 30.3z" />
          <path fill="#e4edf5" d="M98.8.8 10.3 2.6 0 9.2l21.3 27.5z" />
          <path className="plane__band" d="M50.2 23.3 34.1 2.5h-6l17.8 22.9z" />
          <path fill="#fff" d="M99.3 1.3 60.7 58.8l-12 4.7L25 40.7z" />
          <path className="plane__band" d="m52.7 26 18 17.3-2.5 3.9-19.7-18.9z" />
        </g>
      </svg>
      <p>
        <span>
          {invoice.sentAt ? 'odesláno' : 'vystaveno'}{' '}
          <strong>{dayText(invoice.sentAt ?? invoice.issueDate) || 'bez data'}</strong>
        </span>
        <span>
          {invoice.paid ? 'zaplaceno' : 'splatnost'}{' '}
          <strong>{dayText(invoice.paid ? (invoice.paidAt ?? '') : invoice.dueDate) || 'bez data'}</strong>
        </span>
      </p>
    </div>
  );
}
