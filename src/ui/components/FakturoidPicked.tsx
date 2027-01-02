import { useMemo, useState } from 'react';
import type { FakturoidRow } from '../../domain/fakturoidExport';
import { planFakturoidImport } from '../../domain/fakturoidImport';
import { todayIso } from '../clock';
import { czechPlural, INVOICES } from '../czechPlural';
import { useStore } from '../StoreProvider';
import { notStored } from '../texts';
import { FakturoidPreview } from './FakturoidPreview';
import { useToast } from './Toast';

interface FakturoidPickedProps {
  rows: FakturoidRow[];
  fileName: string;
  onClose: () => void;
}

/** What the picked export would add, and the import itself. */
export function FakturoidPicked({ rows, fileName, onClose }: FakturoidPickedProps) {
  const { data, dispatch } = useStore();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const today = todayIso();
  // From the data as it is now: what another tab stores under an open preview changes it.
  const plan = useMemo(() => planFakturoidImport(rows, data, today), [rows, data, today]);

  const confirm = () => {
    const outcome = dispatch({ type: 'invoices/import', invoices: plan.invoices, now: new Date().toISOString() });
    if (outcome.result === 'rejected') {
      setError(outcome.reason);
      return;
    }
    if (outcome.result === 'stored') toast(`Hotovo. Přidáno: ${czechPlural(plan.invoices.length, INVOICES)}.`, 'happy');
    else toast(notStored('přidané faktury zůstanou'));
    onClose();
  };

  return <FakturoidPreview plan={plan} fileName={fileName} error={error} onConfirm={confirm} onCancel={onClose} />;
}
