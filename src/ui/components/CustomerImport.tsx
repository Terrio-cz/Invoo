import { usePickedImport } from '../usePickedImport';
import { ImportFileInput } from './ImportFileInput';
import './importCard.css';

// As with the Fakturoid import, the rest loads with the first picked file.
const loadImport = () => Promise.all([import('../readCustomerFile'), import('./CustomerPicked')]);

async function readPicked(
  [{ readCustomerFile }, { CustomerPicked }]: Awaited<ReturnType<typeof loadImport>>,
  file: File,
) {
  return { name: file.name, content: await readCustomerFile(file), Preview: CustomerPicked };
}

/** Customers from a CSV table: pick the file, see what will happen, confirm. */
export function CustomerImport() {
  const { picked, reading, error, input, pick, close, onClick } = usePickedImport(loadImport, readPicked);
  return (
    <div className="import-card customer-import" onClick={onClick}>
      {picked ? (
        <picked.Preview file={picked.content} fileName={picked.name} onClose={close} />
      ) : (
        <ImportFileInput
          id="customer-import"
          hint="Máš odběratele v tabulce? Vyber soubor CSV, nejdřív ti ukážeme, co se přidá."
          label="Importovat CSV"
          // A workbook is refused with what to do about it; hidden in the dialog it would only look lost.
          accept=".csv,.xlsx,.xls,text/csv"
          error={error}
          input={input}
          onPick={(file) => void pick(file)}
        />
      )}
      <p className="field__hint" role="status">
        {reading ? 'Čteme soubor…' : ''}
      </p>
    </div>
  );
}
