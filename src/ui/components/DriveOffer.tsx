import { useState } from 'react';
import { browserStorage } from '../browserStorage';
import { closeDriveOffer, isDriveOfferClosed } from '../driveOfferClosed';
import { DRIVE_CONNECT, DRIVE_OFFER } from '../driveText';
import { useLinkedFile } from '../LinkedFileProvider';
import { useStore } from '../StoreProvider';
import { useDriveActions } from '../useDriveActions';
import { DrivePrivacyLink } from './DrivePrivacyLink';
import './drive.css';

interface DriveOfferProps {
  /** Called after "Teď ne", which makes the card and the focused button disappear. */
  onClose: () => void;
}

/** Offers Google Drive once there is an invoice to lose, until the user connects it or says no for good. */
export function DriveOffer({ onClose }: DriveOfferProps) {
  const { data } = useStore();
  const { drive, link } = useLinkedFile();
  const actions = useDriveActions();
  const { storage } = browserStorage();
  const [closed, setClosed] = useState(() => isDriveOfferClosed(storage));
  if (!actions || closed || link.kind !== 'off' || data.invoices.length === 0 || drive?.state.phase !== 'idle') {
    return null;
  }

  const close = () => {
    closeDriveOffer(storage);
    setClosed(true);
    onClose();
  };
  return (
    <section className="card linked-file" aria-labelledby="drive-offer-title">
      <h2 className="card__title" id="drive-offer-title">
        Ať o faktury nepřijdeš
      </h2>
      <p>{DRIVE_OFFER}</p>
      <div className="linked-file__actions">
        <button type="button" className="btn btn--primary btn--sm" onClick={actions.connect}>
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
