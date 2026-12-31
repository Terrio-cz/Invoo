import { useMemo, useRef, useState, type RefObject } from 'react';
import type { Invoice } from '../../domain/invoice';
import { formatCzk } from '../../domain/money';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { lastFinishedVatPeriod, vatPeriodKey, type VatPeriod, type VatPeriodKind } from '../../domain/vatPeriod';
import { vatPeriods, vatSummary } from '../../domain/vatSummary';
import { downloadText } from '../../storage/backupFile';
import { czechPlural, INVOICES } from '../czechPlural';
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
  today: string;
}

interface BodyProps extends VatSummaryProps {
  panel: RefObject<HTMLDetailsElement | null>;
  kind: VatPeriodKind;
  onKind: (kind: VatPeriodKind) => void;
  period: VatPeriod;
  onPeriod: (period: VatPeriod) => void;
}

/** Rendered only in an open panel, so that a closed one costs nothing on every search keystroke of the list. */
function Body({ invoices, profile, profileSaved, today, panel, kind, onKind, period, onPeriod }: BodyProps) {
  const toast = useToast();
  const ico = profile?.party.ico ?? '';
  const summary = useMemo(() => vatSummary(invoices, ico, period), [invoices, ico, period]);
  // The chosen period stays on offer when its last invoice disappears.
  const offered = new Map([...vatPeriods(invoices, ico, kind, today), period].map((p) => [vatPeriodKey(p), p]));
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

/** Output VAT by month or quarter for a VAT payer, collapsed until asked for. */
export function VatSummary(props: VatSummaryProps) {
  const panel = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<VatPeriodKind>('month');
  const [chosen, setChosen] = useState<Record<VatPeriodKind, VatPeriod>>(() => ({
    month: lastFinishedVatPeriod(props.today, 'month'),
    quarter: lastFinishedVatPeriod(props.today, 'quarter'),
  }));
  if (!props.profile?.vatPayer) return null;

  return (
    <details className="card vat-summary" ref={panel} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>DPH za měsíc nebo čtvrtletí</summary>
      {open && (
        <Body
          {...props}
          panel={panel}
          kind={kind}
          onKind={setKind}
          period={chosen[kind]}
          onPeriod={(period) => setChosen({ ...chosen, [kind]: period })}
        />
      )}
    </details>
  );
}
