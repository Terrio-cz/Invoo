import { useRef } from 'react';
import type { Invoice } from '../../domain/invoice';
import type { SupplierProfile } from '../../domain/supplierProfile';
import {
  isVatPeriod,
  lastFinishedVatPeriod,
  vatPeriodKey,
  type VatPeriod,
  type VatPeriodKind,
} from '../../domain/vatPeriod';
import { vatPeriods } from '../../domain/vatSummary';
import { todayIso } from '../clock';
import { isFlag, isOneOf, usePanelChoice, type ChoiceChecks } from '../panelChoice';
import { vatPeriodLabel } from '../vatSummaryText';
import { Field } from './Field';
import { YearlyPanel } from './YearlyPanel';

const KINDS: [VatPeriodKind, string][] = [
  ['month', 'Měsíčně'],
  ['quarter', 'Čtvrtletně'],
];

const loadBody = () => import('./VatSummaryBody');

interface VatSummaryProps {
  invoices: Invoice[];
  profile: SupplierProfile | null;
  profileSaved: boolean;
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
  // Read here, not handed down: the switch, the select and opening the panel render only this component, and the day
  // of the page it is on is as old as that page's last own render.
  const today = todayIso();
  const period = choice[kind] ?? lastFinishedVatPeriod(today, kind);
  // The chosen period stays on offer when its last invoice disappears.
  const offered = new Map(
    (open ? [...vatPeriods(props.invoices, kind, today), period] : []).map((p) => [vatPeriodKey(p), p]),
  );
  const options = [...offered].sort(([a], [b]) => (a < b ? 1 : -1));

  return (
    <YearlyPanel
      className="vat-summary"
      title="DPH za měsíc nebo čtvrtletí"
      purpose="Čísla k přiznání, která po plátci chce finanční úřad nebo účetní."
      open={open}
      onToggle={(next) => choose({ open: next })}
      panel={panel}
      load={loadBody}
      body={({ VatSummaryBody }) => <VatSummaryBody {...props} today={today} panel={panel} period={period} />}
    >
      {open ? (
        <div className="yearly__controls vat-summary__controls">
          <div className="field">
            <span className="field__label" id="vs-kind">
              Přiznání k DPH podávám
            </span>
            <div className="segmented" role="group" aria-labelledby="vs-kind">
              {KINDS.map(([value, label]) => (
                <button key={value} type="button" aria-pressed={kind === value} onClick={() => choose({ kind: value })}>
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
              onChange={(event) => choose({ [kind]: offered.get(event.target.value) ?? period })}
            >
              {options.map(([key, option]) => (
                <option key={key} value={key}>
                  {vatPeriodLabel(option)}
                </option>
              ))}
            </select>
          </Field>
        </div>
      ) : null}
    </YearlyPanel>
  );
}
