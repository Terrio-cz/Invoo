import { usePickedImport } from '../usePickedImport';
import { IconFile } from './Icons';
import { ImportFileInput } from './ImportFileInput';
import './importCard.css';

// Most visits of the settings import nothing: reading and planning an export load with the first picked file.
const loadImport = () => Promise.all([import('../readFakturoidFile'), import('./FakturoidPicked')]);

async function readPicked(
  [{ readFakturoidFile }, { FakturoidPicked }]: Awaited<ReturnType<typeof loadImport>>,
  file: File,
) {
  return { name: file.name, rows: await readFakturoidFile(file), Preview: FakturoidPicked };
}

/** Invoices and customers from a Fakturoid export: pick the file, see what will happen, confirm. */
export function FakturoidImport() {
  const { picked, reading, error, input, pick, close, onClick } = usePickedImport(loadImport, readPicked);
  return (
    <section className="block import-card" aria-labelledby="fakturoid-title" onClick={onClick}>
      <h2 id="fakturoid-title">
        <IconFile />
        Import z Fakturoidu
      </h2>
      {picked ? (
        <picked.Preview rows={picked.rows} fileName={picked.name} onClose={close} />
      ) : (
        <ImportFileInput
          id="fakturoid"
          hint={
            'Přenes si sem starší faktury a odběratele. Stáhni si ve Fakturoidu export faktur a stažený soubor vyber ' +
            'tady. Nejdřív ti ukážeme, co se přidá.'
          }
          label="Vybrat soubor z Fakturoidu"
          accept=".csv,text/csv"
          error={error}
          input={input}
          onPick={(file) => void pick(file)}
        />
      )}
      <p className="field__hint" role="status">
        {reading ? 'Čteme soubor…' : ''}
      </p>
    </section>
  );
}
