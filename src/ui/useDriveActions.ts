import type { ConnectOutcome } from '../storage/driveConnection';
import { useToast } from './components/Toast';
import { pageAfterSignIn } from './driveLeave';
import { connectText, DRIVE_DISCONNECTED, DRIVE_NOT_DISCONNECTED } from './driveText';
import { useLinkedFile } from './linkedFileContext';

export interface DriveActions {
  connect: () => void;
  takeOtherAccount: () => void;
  saveAgain: () => void;
  disconnect: () => void;
}

/** What the user can do about Google Drive, each with its answer; null where it cannot be connected. */
export function useDriveActions(): DriveActions | null {
  const { drive, engine } = useLinkedFile();
  const toast = useToast();
  if (!drive || !engine) return null;
  const { connection } = drive;
  const page = () => pageAfterSignIn(window.location.hash);
  const tell = async (action: Promise<ConnectOutcome>) => {
    const outcome = await action;
    // Connected without leaving the page: from the landing page the invoices are the next thing to see.
    if (outcome === 'connected' && window.location.hash !== page()) window.location.hash = page();
    const text = connectText(outcome, { ...engine.getState(), state: connection.getState() });
    if (text !== null) toast(text, outcome === 'connected' ? 'happy' : 'watch');
  };
  const disconnect = async () => {
    const done = await connection.disconnect();
    toast(done ? DRIVE_DISCONNECTED : DRIVE_NOT_DISCONNECTED, done ? undefined : 'watch');
  };
  return {
    connect: () => void tell(connection.connect(page())),
    takeOtherAccount: () => void tell(connection.takeOtherAccount(page())),
    saveAgain: () => void tell(connection.saveAgain(page())),
    disconnect: () => void disconnect(),
  };
}
