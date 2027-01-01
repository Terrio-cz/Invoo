import { formatCzechDate } from '../../../domain/dates';
import { CUSTOMERS, czechPlural, INVOICES } from '../../czechPlural';
import { IconDownload, IconShield, IconUpload } from '../../components/Icons';
import { useLinkedFile } from '../../linkedFileContext';
import { afterClearing, storedWhere } from '../../linkedFileText';
import type { SettingsState } from './useSettings';

/** Where the invoices are, the backup and the way back from it. */
export function DataSection({ settings }: { settings: SettingsState }) {
  const { data, storing, canWrite, newer, pending, fileInput, exportBackup, pickFile, confirmRestore, cancelRestore } =
    settings;
  const file = useLinkedFile();
  const linkedName = 'name' in file.link ? file.link.name : null;
  return (
    <section className="card card--dark">
      <h2 className="card__title">
        <IconShield />
        Data a záloha
      </h2>
      <p>
        {storedWhere(file.link, storing, file.place)}: {czechPlural(data.invoices.length, INVOICES)}, tvoje údaje,
        uložení odběratelé a položky. {afterClearing(file.link, storing, file.place)}
      </p>
      <p className="backup__last">
        {data.lastBackupAt ? `Poslední záloha: ${formatCzechDate(data.lastBackupAt)}` : 'Zálohu jsi zatím neudělal.'}
      </p>
      <button type="button" className="btn btn--primary" onClick={exportBackup}>
        <IconDownload size={18} />
        Stáhnout zálohu (JSON)
      </button>
      <input
        ref={fileInput}
        id="restore-file"
        className="visually-hidden file-input"
        type="file"
        accept="application/json,.json"
        onChange={(event) => void pickFile(event.target.files?.[0])}
      />
      <label className="btn btn--light" htmlFor="restore-file">
        <IconUpload size={18} />
        Obnovit ze souboru
      </label>
      {pending ? (
        <div className="restore" role="alert">
          <p>
            Soubor <strong>{pending.fileName}</strong>: {czechPlural(pending.data.invoices.length, INVOICES)},{' '}
            {czechPlural(pending.data.customers.length, CUSTOMERS)}. Obnovit data? Přepíše to všechno, co je teď
            uložené.
            {file.place === 'drive' ? ' Změní se i faktury na Google Disku.' : null}
            {file.place !== 'drive' && linkedName !== null ? ' Změní se i připojený soubor.' : null}
            {canWrite || newer ? null : ' Přepíše to i původní nečitelná data: nejdřív si je nahoře stáhni.'}
          </p>
          <div className="restore__actions">
            <button type="button" className="btn btn--primary btn--sm" onClick={confirmRestore}>
              Obnovit data
            </button>
            <button type="button" className="btn btn--light btn--sm" onClick={cancelRestore}>
              Zrušit
            </button>
          </div>
        </div>
      ) : null}
      <p className="backup__last">Před obnovou si raději stáhni zálohu současných dat.</p>
    </section>
  );
}
