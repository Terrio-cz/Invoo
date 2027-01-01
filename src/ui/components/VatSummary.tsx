import { useMemo, useRef, type RefObject } from 'react';
import type { Invoice } from '../../domain/invoice';
import { formatCzk } from '../../domain/money';
import type { SupplierProfile } from '../../domain/supplierProfile';
import {
  isVatPeriod,
  lastFinishedVatPeriod,
  vatPeriodKey,
  type VatPeriod,
  type VatPeriodKind,
} from '../../domain/vatPeriod';
import { vatPeriods, vatSummary } from '../../domain/vatSummary';
import { downloadText } from '../../storage/backupFile';
import { todayIso } from '../clock';
import { czechPlural, INVOICES } from '../czechPlural';
import { isFlag, isOneOf, usePanelChoice, type ChoiceChecks } from '../panelChoice';
import { printElement } from '../printElement';
import { vatSummaryCsv, vatSummaryFileName } from '../vatSummaryCsv';
import { vatPeriodLabel } from '../vatSummaryText';
import { Field } from './Field';
import { IconDownload } from './Icons';
import { useToast } from './Toast';
import { VatReport } from './VatReport';
import './vatSummary.css';

const KINDS: [VatPeriodKind, string][] = [
  ['month', 'Měsíčně'],
  ['quarter', 'Čtvrtletně'],
];

interface VatSummaryProps {
  invoices: Invoice[];
  profile: SupplierProfile | null;
  profileSaved: boolean;
}

interface BodyProps extends VatSummaryProps {
  today: string;
  panel: RefObject<HTMLDetailsElement | null>;
  kind: VatPeriodKind;
  onKind: (kind: VatPeriodKind) => void;
  period: VatPeriod;
  onPeriod: (period: VatPeriod) => void;
}

/** Rendered only in an open panel: a closed one neither sums the invoices nor puts their rows on the page. */
function Body({ invoices, profile, profileSaved, today, panel, kind, onKind, period, onPeriod }: BodyProps) {
  const toast = useToast();
  const ico = profile?.party.ico ?? '';
  const summary = useMemo(() => vatSummary(invoices, ico, period), [invoices, ico, period]);
  // The chosen period stays on offer when its last invoice disappears.
  const offered = new Map([...vatPeriods(invoices, kind, today), period].map((p) => [vatPeriodKey(p), p]));
  const options = [...offered].sort(([a], [b]) => (a < b ? 1 : -1));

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
      <div className="vat-summary__controls">
        <div className="field">
          <span className="field__label" id="vs-kind">
            Přiznání k DPH podávám
          </span>
          <div className="segmented" role="group" aria-labelledby="vs-kind">
            {KINDS.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={kind === value} onClick={() => onKind(value)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <Field label="Období" htmlFor="vs-period">
          <select
            id="vs-period"
            className="input"
            value={vatPeriodKey(period)}
            onChange={(event) => onPeriod(offered.get(event.target.value) ?? period)}
          >
            {options.map(([key, option]) => (
              <option key={key} value={key}>
                {vatPeriodLabel(option)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <p className="visually-hidden" role="status">
        {vatPeriodLabel(period)}: {czechPlural(summary.counted.entries.length, INVOICES)}, DPH{' '}
        {formatCzk(summary.counted.vatCents)}
      </p>
      <VatReport summary={summary} profile={profile} profileSaved={profileSaved} today={today} />
      <div className="vat-summary__actions">
        <button type="button" className="btn btn--primary" onClick={print}>
          Vytisknout nebo uložit PDF
        </button>
        <button type="button" className="btn btn--outline" onClick={download}>
          <IconDownload />
          Stáhnout přehled CSV
        </button>
      </div>
    </>
  );
}

/** Only what the user picked: an untouched period moves on with the day. */
interface Choice extends Record<VatPeriodKind, VatPeriod> {
  open: boolean;
  kind: VatPeriodKind;
}

const CHECKS: ChoiceChecks<Choice> = {
  open: isFlag,
  kind: isOneOf(['month', 'quarter']),
  month: (value): value is VatPeriod => isVatPeriod(value, 'month'),
  quarter: (value): value is VatPeriod => isVatPeriod(value, 'quarter'),
};

/** Output VAT by month or quarter for a VAT payer, collapsed until asked for. */
export function VatSummary(props: VatSummaryProps) {
  const panel = useRef<HTMLDetailsElement>(null);
  // Kept over a page that opens anew, as after the access to Google Drive was renewed.
  const [choice, choose] = usePanelChoice('vatSummary', CHECKS);
  const open = choice.open ?? false;
  const kind = choice.kind ?? 'month';
  if (!props.profile?.vatPayer) return null;
  // Read here, not handed down: the switch, the select and opening the panel render only this component, and the list
  // page's day is as old as its last own render.
  const today = todayIso();

  return (
    <details
      className="card vat-summary"
      ref={panel}
      open={open}
      onToggle={(event) => choose({ open: event.currentTarget.open })}
    >
      <summary>DPH za měsíc nebo čtvrtletí</summary>
      {open && (
        <Body
          {...props}
          today={today}
          panel={panel}
          kind={kind}
          onKind={(next) => choose({ kind: next })}
          period={choice[kind] ?? lastFinishedVatPeriod(today, kind)}
          onPeriod={(period) => choose({ [kind]: period })}
        />
      )}
    </details>
  );
}
