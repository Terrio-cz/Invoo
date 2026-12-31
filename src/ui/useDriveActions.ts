import type { ConnectOutcome } from '../storage/driveConnection';
import { useToast } from './components/Toast';
import { connectText, DRIVE_DISCONNECTED } from './driveText';
import { useLinkedFile } from './LinkedFileProvider';

export interface DriveActions {
  connect: () => void;
  takeOtherAccount: () => void;
  saveAgain: () => void;
  disconnect: () => void;
}

/** What the user can do about Google Drive, each with its answer; null where it cannot be connected. */
export function useDriveActions(): DriveActions | null {
  const { drive } = useLinkedFile();
  const toast = useToast();
  if (!drive) return null;
  const { connection } = drive;
  const page = () => window.location.hash;
  const tell = async (action: Promise<ConnectOutcome>) => {
    const outcome = await action;
    const text = connectText(outcome);
    if (text !== null) toast(text, outcome === 'connected' ? 'happy' : 'watch');
  };
  return {
    connect: () => void tell(connection.connect(page())),
    takeOtherAccount: () => void tell(connection.takeOtherAccount(page())),
    saveAgain: () => void tell(connection.saveAgain(page())),
    disconnect: () => void connection.disconnect().then(() => toast(DRIVE_DISCONNECTED)),
  };
}
