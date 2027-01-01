import { useMemo, useRef, useState } from 'react';
import { defaultIncomeYear, incomeSummary, incomeYears } from '../../domain/incomeSummary';
import type { Invoice } from '../../domain/invoice';
import { LUMP_SUM_RATES, type LumpSumRate } from '../../domain/lumpSum';
import { formatCzk } from '../../domain/money';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { downloadText } from '../../storage/backupFile';
import { czechPlural, INVOICES } from '../czechPlural';
import { incomeSummaryCsv, incomeSummaryFileName } from '../incomeSummaryCsv';
import { printElement } from '../printElement';
import { LUMP_SUM_ACTIVITY } from '../texts';
import { Field } from './Field';
import { IconDownload } from './Icons';
import { IncomeReport } from './IncomeReport';
import { useToast } from './Toast';
import './yearlySummary.css';

interface IncomeSummaryProps {
  invoices: Invoice[];
  profile: SupplierProfile | null;
  profileSaved: boolean;
  today: string;
}

/** The yearly income for the tax return with the lump-sum estimate, collapsed until asked for. */
export function IncomeSummary({ invoices, profile, profileSaved, today }: IncomeSummaryProps) {
  const toast = useToast();
  const panel = useRef<HTMLDetailsElement>(null);
  const [year, setYear] = useState(() => defaultIncomeYear(today));
  const [open, setOpen] = useState(false);
  const [rate, setRate] = useState<LumpSumRate>(60);
  const ico = profile?.party.ico ?? '';
  const summary = useMemo(() => incomeSummary(invoices, ico, year), [invoices, ico, year]);
  // The chosen year stays on offer when its last payment is unmarked.
  const years = [...new Set([...incomeYears(invoices, today), year])].sort((a, b) => b - a);

  const download = () => {
    const name = incomeSummaryFileName(year);
    downloadText(incomeSummaryCsv(summary, rate, profile, profileSaved, today), name, 'text/csv;charset=utf-8');
    toast(`Přehled se stahuje jako ${name}.`);
  };

  return (
    <details className="card yearly income-summary" ref={panel} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <span className="yearly__title">Příjmy pro daňové přiznání</span>
        <span className="yearly__for">Jednou za rok: kolik peněz ti přišlo a odhad výdajů paušálem.</span>
      </summary>
      <div className="yearly__controls income-summary__controls">
        <Field label="Rok" htmlFor="is-year">
          <select id="is-year" className="input" value={year} onChange={(event) => setYear(Number(event.target.value))}>
            {years.map((option) => (
              <option key={option} value={option}>
                {String(option).padStart(4, '0')}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Sazba paušálu" htmlFor="is-rate">
          <select
            id="is-rate"
            className="input"
            value={rate}
            onChange={(event) => setRate(Number(event.target.value) as LumpSumRate)}
          >
            {LUMP_SUM_RATES.map((option) => (
              <option key={option} value={option}>
                {option} %: {LUMP_SUM_ACTIVITY[option]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <p className="visually-hidden" role="status">
        Rok {year}: {czechPlural(summary.counted.entries.length, INVOICES)}, {formatCzk(summary.counted.cents)}
      </p>
      {/* A closed panel renders no rows: the list page re-renders it on every search keystroke. */}
      {open && (
        <IncomeReport summary={summary} rate={rate} profile={profile} profileSaved={profileSaved} today={today} />
      )}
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
    </details>
  );
}
