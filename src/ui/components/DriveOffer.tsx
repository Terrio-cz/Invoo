import { useState } from 'react';
import { backupReminder } from '../../domain/backupReminder';
import { browserStorage } from '../browserStorage';
import { todayIso } from '../clock';
import { closeDriveOffer, isDriveOfferClosed } from '../driveOfferClosed';
import { DRIVE_CONNECT, DRIVE_OFFER } from '../driveText';
import { useLinkedFile } from '../linkedFileContext';
import { useStore } from '../StoreProvider';
import { useDriveActions } from '../useDriveActions';
import { useOpenSalesRecord } from '../useOpenSalesRecord';
import { DrivePrivacyLink } from './DrivePrivacyLink';
import './drive.css';

interface DriveOfferProps {
  /** Called after "Teď ne", which makes the card and the focused button disappear. */
  onClose: () => void;
}

/**
 * Offers Google Drive once there is an invoice to lose, until the user connects it or says no for good. From the day
 * the backup reminder is due it is that one that offers it, also while it is put off; while the sales card is open, the
 * offer waits: one voice at a time.
 */
export function DriveOffer({ onClose }: DriveOfferProps) {
  const { data, persistent, canWrite, legacyBlocking } = useStore();
  const { drive, link } = useLinkedFile();
  const actions = useDriveActions();
  const { storage } = browserStorage();
  const [closed, setClosed] = useState(() => isDriveOfferClosed(storage));
  const salesOpen = useOpenSalesRecord() !== null;
  const saving = persistent && canWrite && !legacyBlocking;
  const reminded =
    backupReminder({
      invoiceCount: data.invoices.length,
      lastBackupAt: data.lastBackupAt,
      snoozedOn: null,
      today: todayIso(),
      persistent,
      canWrite,
      legacyBlocking,
      fileSaved: false,
    }) !== null;
  const due = saving && !reminded && link.kind === 'off' && data.invoices.length > 0;
  if (!actions || closed || salesOpen || !due || drive?.state.phase !== 'idle') return null;

  const close = () => {
    closeDriveOffer(storage);
    setClosed(true);
    onClose();
  };
  return (
    <section className="card drive-offer linked-file" aria-labelledby="drive-offer-title">
      <h2 className="card__title" id="drive-offer-title">
        Ať o faktury nepřijdeš
      </h2>
      <p>{DRIVE_OFFER}</p>
      <div className="linked-file__actions">
        <button type="button" className="btn btn--outline btn--sm" onClick={actions.connect}>
          {DRIVE_CONNECT}
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={close}>
          Teď ne
        </button>
      </div>
      <DrivePrivacyLink />
    </section>
  );
}
