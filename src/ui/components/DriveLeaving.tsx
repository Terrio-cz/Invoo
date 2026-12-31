import './drive.css';

/** Shown while the page is about to leave for Google, or to find out that it need not. */
export function DriveLeaving() {
  return (
    <p className="drive-leaving" role="status">
      Načítám tvoje faktury…
    </p>
  );
}
