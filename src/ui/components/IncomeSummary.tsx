import { useMemo, useRef } from 'react';
import { defaultIncomeYear, incomeSummary, incomeYears } from '../../domain/incomeSummary';
import type { Invoice } from '../../domain/invoice';
import { LUMP_SUM_RATES, type LumpSumRate } from '../../domain/lumpSum';
import { formatCzk } from '../../domain/money';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { todayIso } from '../clock';
import { documentCount } from '../czechPlural';
import { isFlag, isOneOf, isWholeWithin, usePanelChoice, type ChoiceChecks } from '../panelChoice';
import { LUMP_SUM_ACTIVITY } from '../incomeText';
import { Field } from './Field';
import { YearlyPanel } from './YearlyPanel';

const loadBody = () => import('./IncomeSummaryBody');

interface IncomeSummaryProps {
  invoices: Invoice[];
  profile: SupplierProfile | null;
  profileSaved: boolean;
}

/** Only what the user picked: an untouched year moves on with the day. */
interface Choice {
  open: boolean;
  year: number;
  rate: LumpSumRate;
}

const CHECKS: ChoiceChecks<Choice> = { open: isFlag, year: isWholeWithin(1, 9999), rate: isOneOf(LUMP_SUM_RATES) };

/** The yearly income for the tax return with the lump-sum estimate, collapsed until asked for. */
export function IncomeSummary({ invoices, profile, profileSaved }: IncomeSummaryProps) {
  const panel = useRef<HTMLDetailsElement>(null);
  // Kept over a page that opens anew, as after the access to Google Drive was renewed.
  const [choice, choose] = usePanelChoice('incomeSummary', CHECKS);
  // Read here, not handed down: opening the panel renders only this component, and the day of the page it is on is as
  // old as that page's last own render.
  const today = todayIso();
  // `Number` shows the compiler's lint that the year is a value of its own, which the memo below may depend on.
  const year = Number(choice.year ?? defaultIncomeYear(today));
  const rate = choice.rate ?? 60;
  const ico = profile?.party.ico ?? '';
  const summary = useMemo(() => incomeSummary(invoices, ico, year), [invoices, ico, year]);
  // The chosen year stays on offer when its last payment is unmarked.
  const years = [...new Set([...incomeYears(invoices, today), year])].sort((a, b) => b - a);

  return (
    <YearlyPanel
      className="income-summary"
      title="Příjmy pro daňové přiznání"
      purpose="Jednou za rok: kolik peněz ti přišlo a odhad výdajů paušálem."
      open={choice.open ?? false}
      onToggle={(open) => choose({ open })}
      panel={panel}
      load={loadBody}
      body={({ IncomeSummaryBody }) => (
        <IncomeSummaryBody
          summary={summary}
          rate={rate}
          profile={profile}
          profileSaved={profileSaved}
          today={today}
          panel={panel}
        />
      )}
    >
      <div className="yearly__controls income-summary__controls">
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
        Rok {year}: {documentCount(summary.counted.entries.map(({ invoice }) => invoice))},{' '}
        {formatCzk(summary.counted.cents)}
      </p>
    </YearlyPanel>
  );
}
