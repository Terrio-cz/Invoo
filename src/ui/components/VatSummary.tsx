import { useRef, useState } from 'react';
import type { Invoice } from '../../domain/invoice';
import type { SupplierProfile } from '../../domain/supplierProfile';
import { lastFinishedVatPeriod, type VatPeriod, type VatPeriodKind } from '../../domain/vatPeriod';
import { todayIso } from '../clock';
import { YearlyPanel } from './YearlyPanel';

const loadBody = () => import('./VatSummaryBody');

interface VatSummaryProps {
  invoices: Invoice[];
  profile: SupplierProfile | null;
  profileSaved: boolean;
}

/** Output VAT by month or quarter for a VAT payer, collapsed until asked for. */
export function VatSummary(props: VatSummaryProps) {
  const panel = useRef<HTMLDetailsElement>(null);
  const [kind, setKind] = useState<VatPeriodKind>('month');
  // Only what the user picked: an untouched period moves on with the day.
  const [chosen, setChosen] = useState<Partial<Record<VatPeriodKind, VatPeriod>>>({});
  if (!props.profile?.vatPayer) return null;
  // Read here, not handed down: the switch, the select and opening the panel render only this component, and the list
  // page's day is as old as its last own render.
  const today = todayIso();

  return (
    <YearlyPanel
      className="vat-summary"
      title="DPH za měsíc nebo čtvrtletí"
      purpose="Čísla k přiznání, která po plátci chce finanční úřad nebo účetní."
      panel={panel}
      load={loadBody}
      body={({ VatSummaryBody }) => (
        <VatSummaryBody
          {...props}
          today={today}
          panel={panel}
          kind={kind}
          onKind={setKind}
          period={chosen[kind] ?? lastFinishedVatPeriod(today, kind)}
          onPeriod={(period) => setChosen({ ...chosen, [kind]: period })}
        />
      )}
    />
  );
}
