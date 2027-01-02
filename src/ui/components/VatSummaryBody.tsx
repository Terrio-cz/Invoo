import { useMemo, type RefObject } from 'react';
import type { Invoice } from '../../domain/invoice';
import { formatCzk } from '../../domain/money';
import type { SupplierProfile } from '../../domain/supplierProfile';
import type { VatPeriod } from '../../domain/vatPeriod';
import { vatSummary } from '../../domain/vatSummary';
import { downloadText } from '../../storage/backupFile';
import { documentCount } from '../czechPlural';
import { printElement } from '../printElement';
import { vatSummaryCsv, vatSummaryFileName } from '../vatSummaryCsv';
import { vatPeriodLabel } from '../vatSummaryText';
import { IconDownload } from './Icons';
import { useToast } from './Toast';
import { VatReport } from './VatReport';

interface VatSummaryBodyProps {
  invoices: Invoice[];
  profile: SupplierProfile | null;
  profileSaved: boolean;
  today: string;
  panel: RefObject<HTMLDetailsElement | null>;
  period: VatPeriod;
}

/** The report of the open panel: a closed one neither sums the invoices nor puts their rows on the page. */
export function VatSummaryBody({ invoices, profile, profileSaved, today, panel, period }: VatSummaryBodyProps) {
  const toast = useToast();
  const ico = profile?.party.ico ?? '';
  const summary = useMemo(() => vatSummary(invoices, ico, period), [invoices, ico, period]);
  // A browser that skips `afterprint` leaves the other panel's mark behind, and two marked panels print nothing.
  const print = () => {
    if (!panel.current) return;
    for (const marked of document.querySelectorAll<HTMLElement>('[data-printing]')) delete marked.dataset.printing;
    printElement(panel.current, `DPH ${vatPeriodLabel(period)}`);
  };

  const download = () => {
    const name = vatSummaryFileName(period);
    downloadText(vatSummaryCsv(summary, profile, profileSaved, today), name, 'text/csv;charset=utf-8');
    toast(`Přehled se stahuje jako ${name}.`);
  };

  return (
    <>
      <p className="visually-hidden" role="status">
        {vatPeriodLabel(period)}: {documentCount(summary.counted.entries.map(({ invoice }) => invoice))}, DPH{' '}
        {formatCzk(summary.counted.vatCents)}
      </p>
      <VatReport summary={summary} profile={profile} profileSaved={profileSaved} today={today} />
      <div className="yearly__actions vat-summary__actions">
        <button type="button" className="btn btn--dark" onClick={print}>
          Vytisknout nebo uložit PDF
        </button>
        <button type="button" className="btn btn--light" onClick={download}>
          <IconDownload />
          Stáhnout přehled CSV
        </button>
      </div>
    </>
  );
}
