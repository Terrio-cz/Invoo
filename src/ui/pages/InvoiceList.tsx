import { useMemo, useRef, useState } from 'react';
import { invoiceSearchText } from '../../domain/invoiceSearch';
import { getStatus, type InvoiceStatus } from '../../domain/invoiceStatus';
import { invoiceTotals } from '../../domain/invoiceTotals';
import { formatCzkRound } from '../../domain/money';
import { savedProfile } from '../../domain/supplierProfile';
import { todayIso } from '../clock';
import { czechPlural, INVOICES } from '../czechPlural';
import { AccountantExport } from '../components/AccountantExport';
import { DriveOffer } from '../components/DriveOffer';
import { InvoiceBrowser } from '../components/InvoiceBrowser';
import { Eyes } from '../components/Eyes';
import { StatsPanel } from '../components/StatsPanel';
import { useStore } from '../StoreProvider';
import { useDocumentTitle } from '../useDocumentTitle';

export function InvoiceList() {
  const { data } = useStore();
  const today = todayIso();
  // Typing renders only the browser. Its view changes report the day here, so a new day renders the page again.
  const [, setDay] = useState(today);
  const heading = useRef<HTMLHeadingElement>(null);
  useDocumentTitle('Faktury');

  const rows = useMemo(
    () =>
      data.invoices.map((invoice) => {
        // Each invoice with its own supplier snapshot: a later VAT registration never changes an issued total.
        const total = invoiceTotals(invoice).totalCents;
        return { invoice, total, status: getStatus(invoice, today), searchText: invoiceSearchText(invoice, total) };
      }),
    [data.invoices, today],
  );

  const stats = useMemo(() => {
    const sum = (status?: InvoiceStatus) => {
      const selected = status ? rows.filter((row) => row.status === status) : rows;
      return { count: selected.length, total: selected.reduce((s, row) => s + row.total, 0) };
    };
    return { all: sum(), pending: sum('pending'), overdue: sum('overdue'), paid: sum('paid') };
  }, [rows]);

  return (
    <div className="page container">
      <header className="page__head">
        <div>
          <h1 ref={heading} tabIndex={-1}>
            Faktury
          </h1>
          <p className="page__lead">
            {stats.overdue.count > 0
              ? `${czechPlural(stats.overdue.count, INVOICES)} po splatnosti. Stojí za to se připomenout.`
              : 'Nic není po splatnosti. Hlídám dál.'}
          </p>
        </div>
      </header>

      <DriveOffer onClose={() => heading.current?.focus({ preventScroll: true })} />

      <section className="stats" aria-label="Souhrn">
        <div className="stat">
          <span className="stat__label">Celkem vystaveno</span>
          <strong className="stat__value">{formatCzkRound(stats.all.total)}</strong>
          <span className="stat__meta">{czechPlural(stats.all.count, INVOICES)}</span>
        </div>
        <div className="stat">
          <span className="stat__label">Čeká na platbu</span>
          <strong className="stat__value">{formatCzkRound(stats.pending.total)}</strong>
          <span className="stat__meta">{czechPlural(stats.pending.count, INVOICES)} ve splatnosti</span>
        </div>
        <div className={`stat${stats.overdue.count > 0 ? ' stat--alert' : ''}`}>
          <span className="stat__label">Po splatnosti</span>
          <strong className="stat__value">{formatCzkRound(stats.overdue.total)}</strong>
          <span className="stat__meta">{czechPlural(stats.overdue.count, INVOICES)}</span>
          <Eyes size={26} mood={stats.overdue.count > 0 ? 'watch' : 'happy'} variant="solid" className="stat__eyes" />
        </div>
      </section>

      <AccountantExport invoices={data.invoices} vatPayer={savedProfile(data)?.vatPayer ?? false} today={today} />

      <InvoiceBrowser
        invoices={data.invoices}
        rows={rows}
        stats={stats}
        today={today}
        onViewChange={() => setDay(todayIso())}
      />

      <StatsPanel invoices={data.invoices} today={today} />
    </div>
  );
}
