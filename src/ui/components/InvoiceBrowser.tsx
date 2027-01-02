import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import type { CreditBalance } from '../../domain/creditBalance';
import type { Invoice } from '../../domain/invoice';
import { matchesSearch } from '../../domain/invoiceSearch';
import { sortInvoices, type InvoiceSort } from '../../domain/invoiceSort';
import type { InvoiceStatus } from '../../domain/invoiceStatus';
import { formatCzk, formatCzkRound } from '../../domain/money';
import { documentCount } from '../czechPlural';
import {
  FIRST_SHOWN,
  keepListView,
  LIST_TOOLS_FROM,
  paymentButton,
  returnToListView,
  viewFor,
  type ListView,
} from '../invoiceListView';
import { toHash } from '../router';
import { useStore } from '../StoreProvider';
import { dueDateLabel, issuedLabel, sentLabel, stateLabel, paymentMessage, withStoredNote } from '../texts';
import { useDuplicateInvoice } from '../useDuplicateInvoice';
import { useMarkPaid } from '../useMarkPaid';
import { Eyes } from './Eyes';
import { IconCheck, IconSearch, IconUndo } from './Icons';
import { useToast } from './Toast';

export interface InvoiceBrowserRow {
  invoice: Invoice;
  total: number;
  /** What is still owed: the total less the credit notes that lower the payment. */
  owed: number;
  balance: CreditBalance | undefined;
  status: InvoiceStatus;
  searchText: string;
}

interface InvoiceBrowserProps {
  invoices: readonly Invoice[];
  rows: readonly InvoiceBrowserRow[];
  stats: Record<ListView['filter'], { count: number; total: number }>;
  today: string;
  /** Called on every change of the filter, the search or the order. */
  onViewChange: () => void;
  /** The way to the summaries: next to the search, under the rows of a list too short to have one. */
  reports: ReactNode;
}

const MONTH = new Intl.DateTimeFormat('cs-CZ', { month: 'long', year: 'numeric' });
const monthOf = (invoice: Invoice) => invoice.issueDate.slice(0, 7);
function monthTitle(month: string): string {
  if (!month) return 'Bez data vystavení';
  const [y = 0, m = 1] = month.split('-').map(Number);
  const text = MONTH.format(new Date(y, m - 1, 1));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const FILTERS: { id: ListView['filter']; label: string }[] = [
  { id: 'all', label: 'Všechny' },
  { id: 'pending', label: 'Čekají na platbu' },
  { id: 'overdue', label: 'Po splatnosti' },
  { id: 'paid', label: 'Zaplacené' },
  { id: 'refund', label: 'K vrácení' },
];

const SORTS: (InvoiceSort & { label: string })[] = [
  { key: 'number', direction: 'desc', label: 'Nejvyšší číslo' },
  { key: 'number', direction: 'asc', label: 'Nejnižší číslo' },
  { key: 'issueDate', direction: 'desc', label: 'Nejnovější' },
  { key: 'issueDate', direction: 'asc', label: 'Nejstarší' },
  { key: 'dueDate', direction: 'asc', label: 'Nejdřív splatné' },
  { key: 'dueDate', direction: 'desc', label: 'Nejpozději splatné' },
  { key: 'total', direction: 'desc', label: 'Nejvyšší částka' },
  { key: 'total', direction: 'asc', label: 'Nejnižší částka' },
];

const sortValue = ({ key, direction }: InvoiceSort) => `${key}-${direction}`;

/** "Zaplaceno" and its undo; for a credit note whose money goes back "Vráceno" and "Zrušit". */
function PaymentButton({
  invoice,
  kind,
  onPress,
}: {
  invoice: Invoice;
  kind: 'pay' | 'undo' | null;
  onPress: (button: HTMLButtonElement) => void;
}) {
  if (!kind) return null;
  const { number, creditOf } = invoice;
  const words = creditOf
    ? {
        pay: { text: 'Vráceno', name: `Vráceno, dobropis ${number}`, title: 'Peníze jsou vrácené' },
        undo: {
          text: 'Zrušit',
          name: `Zrušit vrácení peněz, dobropis ${number}`,
          title: 'Peníze ještě nejsou vrácené',
        },
      }[kind]
    : {
        pay: { text: 'Zaplaceno', name: `Označit fakturu ${number} jako zaplacenou`, title: 'Označit jako zaplacenou' },
        undo: { text: 'Vrátit', name: `Vrátit fakturu ${number} mezi nezaplacené`, title: 'Vrátit mezi nezaplacené' },
      }[kind];
  return (
    <button
      type="button"
      className="btn btn--outline btn--sm"
      onClick={(event) => onPress(event.currentTarget)}
      aria-label={words.name}
      title={words.title}
    >
      {kind === 'undo' ? <IconUndo size={18} /> : <IconCheck size={18} />}
      <span>{words.text}</span>
    </button>
  );
}

/**
 * The list with its search, filters and sorting. The view state lives here, so that typing re-renders only the list.
 */
export function InvoiceBrowser({ invoices, rows, stats, today, onViewChange, reports }: InvoiceBrowserProps) {
  const { dispatch } = useStore();
  const toast = useToast();
  const duplicate = useDuplicateInvoice();
  const markPaid = useMarkPaid();
  const [view, setView] = useState(() => returnToListView(invoices));
  const tools = invoices.length >= LIST_TOOLS_FROM;
  const applied = useMemo(() => viewFor(view, invoices.length), [view, invoices.length]);
  const { filter, query, sort, shown } = applied;
  const section = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => keepListView(view, invoices), [view, invoices]);

  // Another filter, search or order is another list: it starts from its first rows.
  const change = (patch: Partial<ListView>) => {
    setView((old) => ({ ...old, ...patch, shown: FIRST_SHOWN }));
    onViewChange();
  };

  const sorted = useMemo(() => sortInvoices(rows, sort), [rows, sort]);
  const visible = sorted.filter(
    (row) => (filter === 'all' || row.status === filter) && matchesSearch(row.searchText, query),
  );
  // Months head the list only in an order that keeps each of them together.
  const page = visible.slice(0, shown);
  const months = page.map((row) => monthOf(row.invoice));
  const together = months.every((month, i) => i === 0 || month === months[i - 1] || months.indexOf(month) === i);
  const byMonth = tools && (sort.key === 'issueDate' || sort.key === 'number') && together;
  const monthSum = (month: string) =>
    visible.reduce((s, row) => (monthOf(row.invoice) === month ? s + row.total : s), 0);
  const narrowed = filter !== 'all' || query.trim() !== '';
  // Offered only while money waits to go back, and kept while it is the chosen one.
  const filters = FILTERS.filter(({ id }) => id !== 'refund' || stats.refund.count > 0 || filter === 'refund');

  const rowNumbers = () => list.current?.querySelectorAll<HTMLElement>('.invoice-row__number') ?? [];

  const focusPressedFilter = () => section.current?.querySelector<HTMLElement>('.filter[aria-pressed="true"]')?.focus();

  // The pressed button leaves with the empty state.
  const showAll = () => {
    flushSync(() => change({ filter: 'all', query: '' }));
    focusPressedFilter();
  };

  const showMore = () => {
    flushSync(() => setView((old) => ({ ...old, shown: old.shown * 2 })));
    // The button follows the new rows and may be gone: without this a keyboard user loses the place.
    rowNumbers()[shown]?.focus();
  };

  // A status filter drops the row with the pressed button. Focus goes to a number link or a filter, never to another
  // row's payment button, where a repeated Enter would mark that invoice too.
  const togglePaid = (invoice: Invoice, button: HTMLButtonElement, index: number) => {
    flushSync(() => setPaid(invoice));
    if (button.isConnected && button.offsetParent !== null) return;
    const numbers = rowNumbers();
    const next = numbers[Math.min(index, numbers.length - 1)];
    if (next) next.focus();
    else focusPressedFilter();
  };

  const setPaid = (invoice: Invoice) => {
    if (!invoice.paid) {
      markPaid(invoice);
      return;
    }
    const done = dispatch({ type: 'invoice/setPaid', id: invoice.id, paidAt: null });
    toast(withStoredNote(paymentMessage(invoice, false), done));
  };

  return (
    <section className="list-main container" aria-label="Seznam faktur" ref={section}>
      {tools ? (
        <>
          <div className="tally" role="group" aria-label="Filtr podle stavu">
            {filters.map((item) => (
              <button
                key={item.id}
                type="button"
                className="filter"
                data-state={item.id}
                aria-pressed={filter === item.id}
                onClick={() => {
                  if (item.id !== filter) change({ filter: item.id });
                }}
              >
                <i className="tally__swatch" aria-hidden="true" />
                <span>{item.label}</span>
                <span className="filter__count">{stats[item.id].count}</span>
                <span className="money">{formatCzkRound(stats[item.id].total)}</span>
              </button>
            ))}
          </div>
          <div className="toolbar">
            <label className="search">
              <span className="visually-hidden">Hledat podle čísla, odběratele, IČO, položky nebo částky</span>
              <IconSearch size={18} />
              <input
                type="search"
                placeholder="Hledat fakturu"
                maxLength={100}
                value={query}
                onChange={(event) => change({ query: event.target.value })}
              />
            </label>
            <label className="visually-hidden" htmlFor="invoice-sort">
              Řadit faktury
            </label>
            <select
              id="invoice-sort"
              className="input sort"
              value={sortValue(sort)}
              onChange={(event) => {
                const chosen = SORTS.find((option) => sortValue(option) === event.target.value);
                if (chosen) change({ sort: { key: chosen.key, direction: chosen.direction } });
              }}
            >
              {SORTS.map((option) => (
                <option key={sortValue(option)} value={sortValue(option)}>
                  {option.label}
                </option>
              ))}
            </select>
            {reports}
          </div>
        </>
      ) : null}

      {/* Always in the page: a live region that appears together with its text is not announced. */}
      <p className="visually-hidden" role="status">
        {narrowed ? `Nalezeno: ${documentCount(visible.map((row) => row.invoice))}` : ''}
      </p>

      {visible.length === 0 ? (
        <div className="empty">
          <Eyes size={44} mood="follow" variant="outline" />
          <h2>Tomuhle výběru nic neodpovídá</h2>
          <p>Zkus jiný filtr nebo kratší hledaný text.</p>
          <button type="button" className="btn btn--outline" onClick={showAll}>
            Zobrazit všechny
          </button>
        </div>
      ) : (
        <ul className={`invoices${byMonth ? ' invoices--months' : ''}`} ref={list}>
          {page.map(({ invoice, status, total, owed, balance }, index) => (
            <Fragment key={invoice.id}>
              {byMonth && months[index] !== months[index - 1] ? (
                <li
                  className="month"
                  role="presentation"
                  style={{ '--rows': months.filter((month) => month === months[index]).length } as CSSProperties}
                >
                  <span>{monthTitle(months[index] ?? '')}</span>
                  <span>{formatCzkRound(monthSum(months[index] ?? ''))}</span>
                </li>
              ) : null}
              <li
                className={`invoice-row invoice-row--${status}`}
                aria-setsize={visible.length}
                aria-posinset={index + 1}
              >
                <div className="invoice-row__who">
                  <strong className="invoice-row__customer">{invoice.customer.name}</strong>
                  <span className="invoice-row__meta">
                    {invoice.creditOf ? 'Dobropis ' : null}
                    <a className="invoice-row__number" href={toHash({ name: 'faktura', id: invoice.id })}>
                      {invoice.number}
                    </a>
                    {invoice.creditOf ? <span> k faktuře {invoice.creditOf.number}</span> : null}
                    <span className="invoice-row__sent">
                      , {issuedLabel(invoice)}
                      {invoice.sentAt === null
                        ? ', neodesláno'
                        : invoice.sentAt === invoice.issueDate
                          ? ' a odesláno'
                          : `, ${sentLabel(invoice)}`}
                    </span>
                  </span>
                </div>
                {invoice.creditOf ? null : (
                  <div className="invoice-row__quick">
                    {/* A credited invoice stays as it was: its credit note repeats it. */}
                    {balance ? null : (
                      <a
                        href={toHash({ name: 'upravit', id: invoice.id })}
                        aria-label={`Upravit fakturu ${invoice.number}`}
                      >
                        Upravit
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => duplicate(invoice)}
                      aria-label={`Kopírovat fakturu ${invoice.number}`}
                    >
                      Kopírovat
                    </button>
                  </div>
                )}
                <div className="invoice-row__due">
                  <span className={`chip chip--${status}`}>{stateLabel(invoice, status, today)}</span>
                  {invoice.creditOf || status === 'credited' ? null : <span>splatnost {dueDateLabel(invoice)}</span>}
                  {(status === 'pending' || status === 'overdue') && owed < total ? (
                    <span className="invoice-row__owed">zbývá {formatCzk(owed)}</span>
                  ) : null}
                </div>
                <strong className="invoice-row__total money">{formatCzk(total)}</strong>
                <div className="invoice-row__actions">
                  <PaymentButton
                    invoice={invoice}
                    kind={paymentButton(invoice, balance)}
                    onPress={(button) => togglePaid(invoice, button, index)}
                  />
                </div>
              </li>
            </Fragment>
          ))}
        </ul>
      )}

      {visible.length > shown ? (
        <div className="list-more">
          {/* FIRST_SHOWN takes "prvních"; what is counted may include credit notes. */}
          <p>
            Zobrazeno prvních {shown}, celkem {documentCount(visible.map((row) => row.invoice))}
          </p>
          <button type="button" className="btn btn--outline" onClick={showMore}>
            Zobrazit další
          </button>
        </div>
      ) : null}

      {tools ? null : <div className="list-reports">{reports}</div>}
    </section>
  );
}
