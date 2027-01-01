import './drive.css';

interface DriveLeavingProps {
  /** The user has just asked for it; otherwise the page only makes sure it can load the invoices. */
  connecting: boolean;
}

/** Shown while the page is about to leave for Google, or to find out that it need not. */
export function DriveLeaving({ connecting }: DriveLeavingProps) {
  return (
    <p className="drive-leaving" role="status">
      {connecting ? 'Připojuju Google Disk…' : 'Načítám tvoje faktury…'}
    </p>
  );
}
