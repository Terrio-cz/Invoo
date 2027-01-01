import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Invoice } from '../../domain/invoice';
import { matchesSearch } from '../../domain/invoiceSearch';
import { sortInvoices, type InvoiceSort } from '../../domain/invoiceSort';
import type { InvoiceStatus } from '../../domain/invoiceStatus';
import { formatCzk } from '../../domain/money';
import { todayIso } from '../clock';
import { czechPlural, INVOICES } from '../czechPlural';
import { FIRST_SHOWN, keepListView, returnToListView, type ListView } from '../invoiceListView';
import { toHash } from '../router';
import { useStore } from '../StoreProvider';
import { dueDateLabel, dueLabel, issuedLabel, sentLabel, withStoredNote } from '../texts';
import { useDuplicateInvoice } from '../useDuplicateInvoice';
import { DriveReturning } from './DriveReturning';
import { Eyes } from './Eyes';
import { IconCheck, IconCopy, IconEye, IconPencil, IconSearch, IconUndo } from './Icons';
import { StatusChip } from './StatusChip';
import { useToast } from './Toast';
import './invoiceBrowser.css';

export interface InvoiceBrowserRow {
  invoice: Invoice;
  total: number;
  status: InvoiceStatus;
  searchText: string;
}

interface InvoiceBrowserProps {
  invoices: readonly Invoice[];
  rows: readonly InvoiceBrowserRow[];
  stats: Record<ListView['filter'], { count: number }>;
  today: string;
  /** Called on every change of the filter, the search or the order. */
  onViewChange: () => void;
}

const FILTERS: { id: ListView['filter']; label: string }[] = [
  { id: 'all', label: 'Všechny' },
  { id: 'pending', label: 'Čekají na platbu' },
  { id: 'overdue', label: 'Po splatnosti' },
  { id: 'paid', label: 'Zaplacené' },
];

const SORTS: (InvoiceSort & { label: string })[] = [
  { key: 'number', direction: 'desc', label: 'Číslo od nejvyššího' },
  { key: 'number', direction: 'asc', label: 'Číslo od nejnižšího' },
  { key: 'issueDate', direction: 'desc', label: 'Vystavení od nejnovějšího' },
  { key: 'issueDate', direction: 'asc', label: 'Vystavení od nejstaršího' },
  { key: 'dueDate', direction: 'asc', label: 'Splatnost od nejdřívější' },
  { key: 'dueDate', direction: 'desc', label: 'Splatnost od nejpozdější' },
  { key: 'total', direction: 'desc', label: 'Částka od nejvyšší' },
  { key: 'total', direction: 'asc', label: 'Částka od nejnižší' },
];

const sortValue = ({ key, direction }: InvoiceSort) => `${key}-${direction}`;

/**
 * The list with its search, filters and sorting. The view state lives here, so that typing re-renders only the list.
 */
export function InvoiceBrowser({ invoices, rows, stats, today, onViewChange }: InvoiceBrowserProps) {
  const { dispatch } = useStore();
  const toast = useToast();
  const duplicate = useDuplicateInvoice();
  const [view, setView] = useState(() => returnToListView(invoices));
  const { filter, query, sort, shown } = view;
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
  const narrowed = filter !== 'all' || query.trim() !== '';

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
    if (button.isConnected) return;
    const numbers = rowNumbers();
    const next = numbers[Math.min(index, numbers.length - 1)];
    if (next) next.focus();
    else focusPressedFilter();
  };

  const setPaid = (invoice: Invoice) => {
    if (invoice.paid) {
      const done = dispatch({ type: 'invoice/setPaid', id: invoice.id, paidAt: null });
      toast(withStoredNote(`Faktura ${invoice.number} je zpátky mezi nezaplacenými.`, done));
    } else {
      // The day of the click, not of the last render: the page may have been open since yesterday.
      const done = dispatch({ type: 'invoice/setPaid', id: invoice.id, paidAt: todayIso() });
      const tone = done.result === 'stored' ? 'happy' : 'watch';
      toast(withStoredNote(`Faktura ${invoice.number} je zaplacená. Dobrá práce.`, done), tone);
    }
  };

  return (
    <section className="list-main" aria-label="Seznam faktur" ref={section}>
      <div className="toolbar">
        <div className="filters" role="group" aria-label="Filtr podle stavu">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="filter"
              aria-pressed={filter === item.id}
              onClick={() => {
                if (item.id !== filter) change({ filter: item.id });
              }}
            >
              {item.label}
              <span className="filter__count">{stats[item.id].count}</span>
            </button>
          ))}
        </div>
        <label className="search">
          <span className="visually-hidden">Hledat podle čísla, odběratele, IČO, položky nebo částky</span>
          <IconSearch size={18} />
          <input
            type="search"
            placeholder="Číslo, odběratel, částka…"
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
          className="sort"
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
      </div>

      {/* Always in the page: a live region that appears together with its text is not announced. */}
      <p className="visually-hidden" role="status">
        {narrowed ? `Nalezeno: ${czechPlural(visible.length, INVOICES)}` : ''}
      </p>

      {visible.length === 0 ? (
        <div className="empty">
          <Eyes size={44} mood="follow" variant="outline" />
          <h2>{rows.length === 0 ? 'Zatím tu není žádná faktura' : 'Tomuhle výběru nic neodpovídá'}</h2>
          <p>
            {rows.length === 0
              ? 'Vystav první a objeví se tady i se stavem platby.'
              : 'Zkus jiný filtr nebo kratší hledaný text.'}
          </p>
          {rows.length === 0 ? (
            <a className="btn btn--primary" href={toHash({ name: 'nova' })}>
              Vystavit fakturu
            </a>
          ) : (
            <button type="button" className="btn btn--outline" onClick={showAll}>
              Zobrazit všechny
            </button>
          )}
          {rows.length === 0 ? <DriveReturning /> : null}
        </div>
      ) : (
        <ul className="invoices" ref={list}>
          <li className="invoices__head" aria-hidden="true">
            <span>Číslo</span>
            <span>Odběratel</span>
            <span>Splatnost</span>
            <span className="num">Částka</span>
            <span>Stav</span>
            <span>Akce</span>
          </li>
          {visible.slice(0, shown).map(({ invoice, status, total }, index) => (
            <li key={invoice.id} className="invoice-row" aria-setsize={visible.length} aria-posinset={index + 1}>
              <a className="invoice-row__number" href={toHash({ name: 'faktura', id: invoice.id })}>
                {invoice.number}
              </a>
              <div className="invoice-row__customer">
                <strong>{invoice.customer.name}</strong>
                <span>{issuedLabel(invoice)}</span>
                {invoice.sentAt !== null ? <span>{sentLabel(invoice)}</span> : null}
              </div>
              <div className="invoice-row__due">
                <strong>{dueDateLabel(invoice)}</strong>
                {invoice.dueDate || invoice.paid ? <span>{dueLabel(invoice, today)}</span> : null}
              </div>
              <strong className="invoice-row__total num">{formatCzk(total)}</strong>
              <div className="invoice-row__status">
                <StatusChip status={status} />
              </div>
              <div className="invoice-row__actions">
                <a
                  className="icon-btn"
                  href={toHash({ name: 'faktura', id: invoice.id })}
                  aria-label={`Otevřít fakturu ${invoice.number}`}
                  title="Otevřít"
                >
                  <IconEye />
                </a>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => duplicate(invoice)}
                  aria-label={`Duplikovat fakturu ${invoice.number}`}
                  title="Duplikovat"
                >
                  <IconCopy />
                </button>
                <a
                  className="icon-btn"
                  href={toHash({ name: 'upravit', id: invoice.id })}
                  aria-label={`Upravit fakturu ${invoice.number}`}
                  title="Upravit"
                >
                  <IconPencil />
                </a>
                <button
                  type="button"
                  className={`icon-btn${invoice.paid ? '' : ' icon-btn--accent'}`}
                  onClick={(event) => togglePaid(invoice, event.currentTarget, index)}
                  aria-label={
                    invoice.paid
                      ? `Vrátit fakturu ${invoice.number} mezi nezaplacené`
                      : `Označit fakturu ${invoice.number} jako zaplacenou`
                  }
                  title={invoice.paid ? 'Vrátit mezi nezaplacené' : 'Označit jako zaplacenou'}
                >
                  {invoice.paid ? <IconUndo /> : <IconCheck />}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {visible.length > shown ? (
        <div className="list-more">
          {/* Shown only past FIRST_SHOWN rows, where both counts take "faktur". */}
          <p>
            Zobrazeno prvních {shown}, celkem {visible.length} faktur
          </p>
          <button type="button" className="btn btn--outline" onClick={showMore}>
            Zobrazit další
          </button>
        </div>
      ) : null}
    </section>
  );
}
