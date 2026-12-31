import { isBlank } from '../../storage/syncDecision';
import { useLinkedFile } from '../LinkedFileProvider';
import { useStore } from '../StoreProvider';
import { useDriveActions } from '../useDriveActions';
import './drive.css';

/** The way in for somebody whose invoices are on Google Drive already, on a computer or a phone without any data. */
export function DriveReturning() {
  const { data } = useStore();
  const { drive, link } = useLinkedFile();
  const actions = useDriveActions();
  if (!actions || drive?.state.phase !== 'idle' || link.kind !== 'off' || !isBlank(data)) return null;
  return (
    <p className="drive-returning">
      Už máš faktury na Google Disku?{' '}
      <button type="button" className="drive-returning__button" onClick={actions.connect}>
        Přihlásit se
      </button>
    </p>
  );
}
