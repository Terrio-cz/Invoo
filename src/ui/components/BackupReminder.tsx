import { useState } from 'react';
import { backupReminder } from '../../domain/backupReminder';
import { formatCzechDate } from '../../domain/dates';
import { backupFileName, downloadBackup } from '../../storage/backupFile';
import { isFileSaved } from '../../storage/linkedFileState';
import { readBackupSnooze, saveBackupSnooze } from '../backupSnooze';
import { browserStorage } from '../browserStorage';
import { todayIso } from '../clock';
import { czechPlural, INVOICES } from '../czechPlural';
import { DRIVE_CONNECT } from '../driveText';
import { useLinkedFile } from '../linkedFileContext';
import { useStore } from '../StoreProvider';
import { useDriveActions } from '../useDriveActions';
import '../styles/backupReminder.css';
import { IconDownload, IconShield } from './Icons';
import { useToast } from './Toast';

interface BackupReminderProps {
  /** Set on the landing page: it stays mounted, so a snooze the browser refused to store lasts for the visit. */
  hidden: boolean;
  /** Called after either button, which makes the banner (and the focused button) disappear. */
  onClose: () => void;
}

/** A gentle nudge to download a backup. */
export function BackupReminder({ hidden, onClose }: BackupReminderProps) {
  const { data, dispatch, persistent, canWrite, legacyBlocking } = useStore();
  const file = useLinkedFile();
  const drive = useDriveActions();
  const toast = useToast();
  const { storage } = browserStorage();
  const [snoozedOn, setSnoozedOn] = useState(() => readBackupSnooze(storage));
  const today = todayIso();

  const reason = backupReminder({
    invoiceCount: data.invoices.length,
    lastBackupAt: data.lastBackupAt,
    snoozedOn,
    today,
    persistent,
    canWrite,
    legacyBlocking,
    fileSaved: isFileSaved(file, new Date()),
  });
  if (hidden || reason === null) return null;

  const takeBackup = () => {
    const day = todayIso();
    downloadBackup({ ...data, lastBackupAt: day }, day);
    dispatch({ type: 'backup/exported', at: day });
    toast(`Záloha se stahuje jako ${backupFileName(day)}.`, 'happy');
    onClose();
  };

  const snooze = () => {
    const day = todayIso();
    saveBackupSnooze(storage, day);
    setSnoozedOn(day);
    toast('Dobře, připomenu se za týden.');
    onClose();
  };

  const toDrive = file.place === null ? drive : null;

  return (
    <section className="container banner" aria-label="Připomenutí zálohy">
      <IconShield size={18} />
      <div className="banner__body">
        <p>
          {data.lastBackupAt === null
            ? `Máš tu ${czechPlural(data.invoices.length, INVOICES)} a zatím žádnou zálohu. Kdyby se smazala data ` +
              `prohlížeče, přijdeš o ně. ${toDrive ? 'Nech si faktury ukládat na Google Disk.' : 'Zálohu si ulož do souboru.'}`
            : `Poslední záloha je z ${formatCzechDate(data.lastBackupAt)}. ` +
              `${toDrive ? 'Nech si faktury ukládat na Google Disk' : 'Stáhni si novou'}, ať o nic nepřijdeš, ` +
              'kdyby se smazala data prohlížeče.'}
        </p>
        <div className="banner__actions">
          {toDrive ? (
            <button type="button" className="btn btn--primary btn--sm" onClick={toDrive.connect}>
              {DRIVE_CONNECT}
            </button>
          ) : null}
          <button
            type="button"
            className={`btn ${toDrive ? 'btn--outline' : 'btn--primary'} btn--sm`}
            onClick={takeBackup}
          >
            <IconDownload size={16} />
            Stáhnout zálohu
          </button>
          <button type="button" className={`btn ${toDrive ? 'btn--ghost' : 'btn--outline'} btn--sm`} onClick={snooze}>
            Připomenout později
          </button>
        </div>
      </div>
    </section>
  );
}
