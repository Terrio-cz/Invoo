import type { RefObject } from 'react';
import type { IncomeSummary } from '../../domain/incomeSummary';
import type { LumpSumRate } from '../../domain/lumpSum';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { downloadText } from '../../storage/backupFile';
import { incomeSummaryCsv, incomeSummaryFileName } from '../incomeSummaryCsv';
import { printElement } from '../printElement';
import { IconDownload } from './Icons';
import { IncomeReport } from './IncomeReport';
import { TaxReturnDownload } from './TaxReturnDownload';
import { useToast } from './Toast';

interface IncomeSummaryBodyProps {
  summary: IncomeSummary;
  rate: LumpSumRate;
  profile: SupplierProfile | null;
  profileSaved: boolean;
  today: string;
  panel: RefObject<HTMLDetailsElement | null>;
}

/** The report of the open income panel with what can be done with it. */
export function IncomeSummaryBody({ summary, rate, profile, profileSaved, today, panel }: IncomeSummaryBodyProps) {
  const toast = useToast();
  const { year } = summary;
  const download = () => {
    const name = incomeSummaryFileName(year);
    downloadText(incomeSummaryCsv(summary, rate, profile, profileSaved, today), name, 'text/csv;charset=utf-8');
    toast(`Přehled se stahuje jako ${name}.`);
  };

  return (
    <>
      <IncomeReport summary={summary} rate={rate} profile={profile} profileSaved={profileSaved} today={today} />
      <div className="yearly__actions income-summary__actions">
        <button
          type="button"
          className="btn btn--dark"
          onClick={() => panel.current && printElement(panel.current, `Přehled příjmů ${year}`)}
        >
          Vytisknout nebo uložit PDF
        </button>
        <button type="button" className="btn btn--light" onClick={download}>
          <IconDownload />
          Stáhnout přehled CSV
        </button>
      </div>
      <TaxReturnDownload summary={summary} rate={rate} profileSaved={profileSaved} />
    </>
  );
}
