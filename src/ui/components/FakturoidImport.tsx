import { useEffect, useMemo, useRef, useState } from 'react';
import { parseCsv } from '../../domain/csvReader';
import { FAKTUROID_LIMITS, readFakturoidExport, type FakturoidRow } from '../../domain/fakturoidExport';
import { planFakturoidImport } from '../../domain/fakturoidImport';
import { readCsvText } from '../../storage/csvFile';
import { todayIso } from '../clock';
import { czechPlural, INVOICES } from '../czechPlural';
import { useLoadHold } from '../linkedFileContext';
import { useStore } from '../StoreProvider';
import { notStored } from '../texts';
import { useFocusAfterRemoval } from '../useFocusAfterRemoval';
import { FakturoidPreview } from './FakturoidPreview';
import { IconFile, IconUpload } from './Icons';
import { useToast } from './Toast';
import './fakturoidImport.css';

interface PickedFile {
  name: string;
  rows: FakturoidRow[];
}

/** Invoices and customers from a Fakturoid export: pick the file, see what will happen, confirm. */
export function FakturoidImport() {
  const { data, dispatch } = useStore();
  const toast = useToast();
  const [picked, setPicked] = useState<PickedFile | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // A newer pick, and leaving the page, make the result of an older read worthless.
  const lastRead = useRef(0);
  useEffect(
    () => () => {
      lastRead.current += 1;
    },
    [],
  );
  // What the preview promises was worked out from the data as it is now, and it is gone when the page opens anew.
  useLoadHold(picked !== null || reading);
  const onClick = useFocusAfterRemoval(() => input.current?.focus({ preventScroll: true }));
  const today = todayIso();
  // From the data as it is now: what another tab stores under an open preview changes it.
  const plan = useMemo(() => (picked ? planFakturoidImport(picked.rows, data, today) : null), [picked, data, today]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    lastRead.current += 1;
    const read = lastRead.current;
    setError(null);
    setReading(true);
    try {
      const rows = readFakturoidExport(parseCsv(await readCsvText(file), FAKTUROID_LIMITS));
      if (read === lastRead.current) setPicked({ name: file.name, rows });
    } catch (reason) {
      if (read !== lastRead.current) return;
      setError(reason instanceof Error ? reason.message : 'Soubor se nepodařilo přečíst. Vyber ho prosím znovu.');
      // The same file can be picked again after it was fixed.
      if (input.current) input.current.value = '';
    } finally {
      if (read === lastRead.current) setReading(false);
    }
  };

  const close = () => {
    setPicked(null);
    setError(null);
  };

  const confirm = () => {
    if (!plan) return;
    const outcome = dispatch({ type: 'invoices/import', invoices: plan.invoices, now: new Date().toISOString() });
    if (outcome.result === 'rejected') {
      setError(outcome.reason);
      return;
    }
    if (outcome.result === 'stored') toast(`Hotovo. Přidáno: ${czechPlural(plan.invoices.length, INVOICES)}.`, 'happy');
    else toast(notStored('přidané faktury zůstanou'));
    close();
  };

  return (
    <section className="card fakturoid" aria-labelledby="fakturoid-title" onClick={onClick}>
      <h2 className="card__title" id="fakturoid-title">
        <IconFile />
        Import z Fakturoidu
      </h2>
      {plan && picked ? (
        <FakturoidPreview plan={plan} fileName={picked.name} error={error} onConfirm={confirm} onCancel={close} />
      ) : (
        <>
          <p id="fakturoid-hint">
            Přenes si sem starší faktury a odběratele. Stáhni si ve Fakturoidu export faktur a stažený soubor vyber
            tady. Nejdřív ti ukážeme, co se přidá.
          </p>
          <input
            ref={input}
            id="fakturoid-file"
            className="visually-hidden file-input"
            type="file"
            accept=".csv,text/csv"
            aria-describedby={error ? 'fakturoid-error' : 'fakturoid-hint'}
            aria-invalid={error ? true : undefined}
            onChange={(event) => void pick(event.target.files?.[0])}
          />
          <label className="btn btn--outline" htmlFor="fakturoid-file">
            <IconUpload size={18} />
            Vybrat soubor z Fakturoidu
          </label>
          {error ? (
            <p className="field__hint field__hint--error" id="fakturoid-error" role="alert">
              {error}
            </p>
          ) : null}
        </>
      )}
      <p className="field__hint" role="status">
        {reading ? 'Čteme soubor…' : ''}
      </p>
    </section>
  );
}
