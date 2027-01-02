import { useRef } from 'react';
import { formatCzechDate } from '../../../domain/dates';
import { DriveCard } from '../../components/DriveCard';
import { KeepStorageNote } from '../../components/KeepStorageNote';
import { LinkedFileOption } from '../../components/LinkedFileOption';
import { CUSTOMERS, czechPlural, documentCount } from '../../czechPlural';
import { IconDownload, IconShield, IconUpload } from '../../components/Icons';
import { useLinkedFile } from '../../linkedFileContext';
import { afterClearing, storedWhere } from '../../linkedFileText';
import { useFocusAfterRemoval } from '../../useFocusAfterRemoval';
import type { SettingsState } from './useSettings';

/** Where the invoices are, the backup and the way back from it. */
export function DataSection({ settings }: { settings: SettingsState }) {
  const { data, storing, canWrite, newer, pending, fileInput, exportBackup, pickFile, confirmRestore, cancelRestore } =
    settings;
  const file = useLinkedFile();
  const backupTitle = useRef<HTMLHeadingElement>(null);
  // Answering the restore question takes its buttons away.
  const onBackupClick = useFocusAfterRemoval(() => backupTitle.current?.focus({ preventScroll: true }));
  const linkedName = 'name' in file.link ? file.link.name : null;
  return (
    <section className="block" id="sekce-data" aria-labelledby="sekce-data-title" tabIndex={-1}>
      <h2 id="sekce-data-title">
        <IconShield size={26} />
        Kde máš faktury uložené
      </h2>
      <p>
        {storedWhere(file.link, storing, file.place)}: {documentCount(data.invoices)}, tvoje údaje, uložení odběratelé a
        položky. {afterClearing(file.link, storing, file.place)}
      </p>
      {/* One highlighted step at a time: the bar has it while it is shown. */}
      <DriveCard quiet={settings.barShown} />
      <div className="vault" onClick={onBackupClick}>
        <h3 ref={backupTitle} tabIndex={-1}>
          Záloha do souboru
        </h3>
        <p>
          {data.lastBackupAt
            ? `Poslední zálohu máš z ${formatCzechDate(data.lastBackupAt)}.`
            : 'Zatím žádnou zálohu nemáš.'}
        </p>
        <div className="vault__row">
          <button type="button" className="btn btn--outline" onClick={exportBackup}>
            <IconDownload size={18} />
            Stáhnout zálohu
          </button>
          <input
            ref={fileInput}
            id="restore-file"
            className="visually-hidden file-input"
            type="file"
            accept="application/json,.json"
            onChange={(event) => void pickFile(event.target.files?.[0])}
          />
          <label className="btn btn--ghost" htmlFor="restore-file">
            <IconUpload size={18} />
            Vrátit data ze zálohy
          </label>
        </div>
        {pending ? (
          <div className="restore" role="alert">
            <p>
              Soubor <strong>{pending.fileName}</strong>: {documentCount(pending.data.invoices)},{' '}
              {czechPlural(pending.data.customers.length, CUSTOMERS)}. Obnovit data? Přepíše to všechno, co je teď
              uložené.
              {file.place === 'drive' ? ' Změní se i faktury na Google Disku.' : null}
              {file.place !== 'drive' && linkedName !== null ? ' Změní se i připojený soubor.' : null}
              {canWrite || newer ? null : ' Přepíše to i původní nečitelná data: nejdřív si je nahoře stáhni.'}
            </p>
            {canWrite ? (
              <>
                <p>Nejdřív si stáhni zálohu toho, co tu máš teď.</p>
                <button type="button" className="btn btn--outline btn--sm" onClick={exportBackup}>
                  <IconDownload size={16} />
                  Stáhnout současná data
                </button>
              </>
            ) : null}
            <div className="restore__actions">
              <button type="button" className="btn btn--primary btn--sm" onClick={confirmRestore}>
                Obnovit data
              </button>
              <button type="button" className="btn btn--outline btn--sm" onClick={cancelRestore}>
                Zrušit
              </button>
            </div>
          </div>
        ) : null}
        {storing && file.link.kind !== 'paused' ? <KeepStorageNote invoices={data.invoices} /> : null}
      </div>
      <LinkedFileOption />
    </section>
  );
}
