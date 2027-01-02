import { useMemo, useRef, useState } from 'react';
import { creditBalances } from '../../domain/creditBalance';
import { invoiceSearchText } from '../../domain/invoiceSearch';
import { getStatus, type InvoiceStatus } from '../../domain/invoiceStatus';
import { invoiceTotals } from '../../domain/invoiceTotals';
import { savedProfile } from '../../domain/supplierProfile';
import { todayIso } from '../clock';
import { AccountantExport } from '../components/AccountantExport';
import { LoadFailed } from '../components/LoadFailed';
import { DriveOffer } from '../components/DriveOffer';
import { DriveReturning } from '../components/DriveReturning';
import { InvoiceBrowser } from '../components/InvoiceBrowser';
import { SalesRecordNote } from '../components/SalesRecordNote';
import { SkyBoard } from '../components/SkyBoard';
import { toHash } from '../router';
import { useStore } from '../StoreProvider';
import { useDocumentTitle } from '../useDocumentTitle';
import { useLazyModule } from '../useLazyModule';
import { useMarkPaid } from '../useMarkPaid';

// Below the list and of no use before it is read, so not in the first load.
const loadStats = () => import('../components/StatsPanel');

export function InvoiceList() {
  const { data } = useStore();
  const markPaid = useMarkPaid();
  const today = todayIso();
  // Typing renders only the browser. Its view changes report the day here, so a new day renders the page again.
  const [, setDay] = useState(today);
  const page = useRef<HTMLDivElement>(null);
  useDocumentTitle('Faktury');
  const yearly = useLazyModule(data.invoices.length > 0 ? loadStats : null);

  const rows = useMemo(() => {
    const balances = creditBalances(data.invoices);
    return data.invoices.map((invoice) => {
      // Each invoice with its own supplier snapshot: a later VAT registration never changes an issued total.
      const total = invoiceTotals(invoice).totalCents;
      const balance = balances.get(invoice.id);
      const status = getStatus(invoice, today, balance);
      const owed = balance?.owedCents ?? total;
      return { invoice, total, owed, balance, status, searchText: invoiceSearchText(invoice, total) };
    });
  }, [data.invoices, today]);

  const stats = useMemo(() => {
    const sum = (status?: InvoiceStatus, amount: (row: (typeof rows)[number]) => number = (row) => row.total) => {
      const selected = status ? rows.filter((row) => row.status === status) : rows;
      return { count: selected.length, total: selected.reduce((s, row) => s + amount(row), 0) };
    };
    return {
      all: sum(),
      // What is still on its way, not what the invoices said before their credit notes.
      pending: sum('pending', (row) => row.owed),
      overdue: sum('overdue', (row) => row.owed),
      paid: sum('paid'),
      credited: sum('credited'),
      // Money to give back, said as a positive sum under its own name.
      refund: sum('refund', (row) => -row.total),
    };
  }, [rows]);

  // Everything stands inside .page: a printed summary hides what stands beside it there.
  return (
    <div className="page list-page" ref={page}>
      <SkyBoard rows={rows} today={today} onPaid={markPaid} />
      <SalesRecordNote onClose={() => page.current?.querySelector('h1')?.focus({ preventScroll: true })} />
      <DriveOffer onClose={() => page.current?.querySelector('h1')?.focus({ preventScroll: true })} />
      {rows.length === 0 ? (
        <section className="container starter" aria-label="Jak začít">
          <a href={toHash({ name: 'nastaveni' })}>
            <strong>Vyplň svoje údaje</strong>
            <span>Jméno, IČO a účet zadáš jednou. Pak budou na každé faktuře.</span>
          </a>
          <a href={toHash({ name: 'nova' })}>
            <strong>Vystav fakturu</strong>
            <span>Píšeš větu a vedle ní hned vidíš papír, který dostane zákazník, i s QR platbou.</span>
          </a>
          <a href={toHash({ name: 'nastaveni' })}>
            <strong>Už Invoo znáš?</strong>
            <span>Obnov faktury ze zálohy nebo si připoj soubor z jiného počítače.</span>
          </a>
          <DriveReturning />
        </section>
      ) : (
        <InvoiceBrowser
          invoices={data.invoices}
          rows={rows}
          stats={stats}
          today={today}
          onViewChange={() => setDay(todayIso())}
          tools={
            <AccountantExport invoices={data.invoices} vatPayer={savedProfile(data)?.vatPayer ?? false} today={today} />
          }
        />
      )}
      {yearly.module ? <yearly.module.StatsPanel invoices={data.invoices} today={today} /> : null}
      {yearly.failed ? (
        <LoadFailed what="Přehled za rok se nepodařilo načíst." part={yearly} then=".yearly > summary" />
      ) : null}
    </div>
  );
}
