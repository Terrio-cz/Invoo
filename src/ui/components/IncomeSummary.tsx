import { useMemo, useRef } from 'react';
import { defaultIncomeYear, incomeSummary, incomeYears } from '../../domain/incomeSummary';
import type { Invoice } from '../../domain/invoice';
import { LUMP_SUM_RATES, type LumpSumRate } from '../../domain/lumpSum';
import { formatCzk } from '../../domain/money';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { downloadText } from '../../storage/backupFile';
import { czechPlural, INVOICES } from '../czechPlural';
import { incomeSummaryCsv, incomeSummaryFileName } from '../incomeSummaryCsv';
import { isFlag, isOneOf, isWholeWithin, usePanelChoice, type ChoiceChecks } from '../panelChoice';
import { printElement } from '../printElement';
import { LUMP_SUM_ACTIVITY } from '../texts';
import { Field } from './Field';
import { IconDownload } from './Icons';
import { IncomeReport } from './IncomeReport';
import { useToast } from './Toast';
import './incomeSummary.css';

interface IncomeSummaryProps {
  invoices: Invoice[];
  profile: SupplierProfile | null;
  profileSaved: boolean;
  today: string;
}

/** Only what the user picked: an untouched year moves on with the day. */
interface Choice {
  open: boolean;
  year: number;
  rate: LumpSumRate;
}

const CHECKS: ChoiceChecks<Choice> = { open: isFlag, year: isWholeWithin(1, 9999), rate: isOneOf(LUMP_SUM_RATES) };

/** The yearly income for the tax return with the lump-sum estimate, collapsed until asked for. */
export function IncomeSummary({ invoices, profile, profileSaved, today }: IncomeSummaryProps) {
  const toast = useToast();
  const panel = useRef<HTMLDetailsElement>(null);
  // Kept over a page that opens anew, as after the access to Google Drive was renewed.
  const [choice, choose] = usePanelChoice('incomeSummary', CHECKS);
  const year = choice.year ?? defaultIncomeYear(today);
  const open = choice.open ?? false;
  const rate = choice.rate ?? 60;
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
    <details
      className="card income-summary"
      ref={panel}
      open={open}
      onToggle={(event) => choose({ open: event.currentTarget.open })}
    >
      <summary>Příjmy pro daňové přiznání</summary>
      <div className="income-summary__controls">
        <Field label="Rok" htmlFor="is-year">
          <select
            id="is-year"
            className="input"
            value={year}
            onChange={(event) => choose({ year: Number(event.target.value) })}
          >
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
            onChange={(event) => choose({ rate: Number(event.target.value) as LumpSumRate })}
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
      <div className="income-summary__actions">
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => panel.current && printElement(panel.current, `Přehled příjmů ${year}`)}
        >
          Vytisknout nebo uložit PDF
        </button>
        <button type="button" className="btn btn--outline" onClick={download}>
          <IconDownload />
          Stáhnout přehled CSV
        </button>
      </div>
    </details>
  );
}
