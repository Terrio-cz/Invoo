import { useEffect, useRef, useState } from 'react';
import type { FakturoidRow } from '../../domain/fakturoidExport';
import { useLoadHold } from '../linkedFileContext';
import { useFocusAfterRemoval } from '../useFocusAfterRemoval';
import { useLoadAdvice } from '../useLoadAdvice';
import { IconFile, IconUpload } from './Icons';
import './fakturoidImport.css';

// Most visits of the settings import nothing: reading and planning an export load with the first picked file.
const loadImport = () => Promise.all([import('../readFakturoidFile'), import('./FakturoidPicked')]);

type Preview = typeof import('./FakturoidPicked').FakturoidPicked;

interface PickedFile {
  name: string;
  rows: FakturoidRow[];
  Preview: Preview;
}

/** Invoices and customers from a Fakturoid export: pick the file, see what will happen, confirm. */
export function FakturoidImport() {
  const advice = useLoadAdvice();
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

  const pick = async (file: File | undefined) => {
    if (!file) return;
    lastRead.current += 1;
    const read = lastRead.current;
    setError(null);
    setReading(true);
    const fail = (message: string) => {
      setError(message);
      // The same file can be picked again after it was fixed.
      if (input.current) input.current.value = '';
    };
    try {
      const modules = await loadImport().catch(() => null);
      if (read !== lastRead.current) return;
      if (!modules) {
        fail(`Import se nepodařilo načíst. ${advice}`);
        return;
      }
      const [{ readFakturoidFile }, { FakturoidPicked }] = modules;
      const rows = await readFakturoidFile(file);
      if (read === lastRead.current) setPicked({ name: file.name, rows, Preview: FakturoidPicked });
    } catch (reason) {
      if (read !== lastRead.current) return;
      fail(reason instanceof Error ? reason.message : 'Soubor se nepodařilo přečíst. Vyber ho prosím znovu.');
    } finally {
      if (read === lastRead.current) setReading(false);
    }
  };

  const close = () => {
    setPicked(null);
    setError(null);
  };

  return (
    <section className="block fakturoid" aria-labelledby="fakturoid-title" onClick={onClick}>
      <h2 id="fakturoid-title">
        <IconFile />
        Import z Fakturoidu
      </h2>
      {picked ? (
        <picked.Preview rows={picked.rows} fileName={picked.name} onClose={close} />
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
