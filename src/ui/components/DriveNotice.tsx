import { useLinkedFile, type DriveUi } from '../linkedFileContext';
import { DRIVE_CONNECT, DRIVE_FINISHING, DRIVE_FORGOTTEN, driveText, isDriveNoticed } from '../driveText';
import { useDriveActions } from '../useDriveActions';
import { useFocusAfterRemoval } from '../useFocusAfterRemoval';
import { useLinkFile } from '../useLinkFile';
import { DriveStateActions } from './DriveStateActions';
import { IconAlert } from './Icons';
import './drive.css';

interface DriveNoticeProps {
  drive: DriveUi;
  /** Called when the button the user has just used disappeared with the state it belonged to. */
  onClose: () => void;
}

/** Says on every page that Google Drive needs the user, or is just being connected. Never printed, as any banner. */
export function DriveNotice({ drive, onClose }: DriveNoticeProps) {
  const { link, savedAt, email, place, sync } = useLinkedFile();
  const actions = useDriveActions();
  const linkFile = useLinkFile(sync);
  const onClick = useFocusAfterRemoval(onClose);
  const { state, online } = drive;
  const connecting = state.phase === 'finishing' && place !== 'drive';
  const forgotten = link.kind === 'forgotten' && !connecting;
  if (!connecting && !forgotten && !isDriveNoticed({ link, state })) return null;

  const urgent =
    link.kind === 'conflict' || link.kind === 'paused' || (link.kind === 'problem' && link.problem !== 'write');
  const text = forgotten ? DRIVE_FORGOTTEN : driveText({ link, savedAt, email, state, online });
  return (
    <section className="container banner" aria-label="Google Disk" onClick={onClick}>
      <IconAlert size={18} />
      <div className="banner__body linked-file">
        <p className="linked-file__text" role={urgent ? 'alert' : 'status'}>
          {connecting ? DRIVE_FINISHING : text}
        </p>
        {forgotten && actions ? (
          <div className="linked-file__actions">
            <button type="button" className="btn btn--primary btn--sm" onClick={actions.connect}>
              {DRIVE_CONNECT}
            </button>
            {/* The browser no longer knows which of the two it was. */}
            {sync ? (
              <button type="button" className="btn btn--outline btn--sm" onClick={() => void linkFile('existing')}>
                Připojit existující soubor
              </button>
            ) : null}
          </div>
        ) : (
          <DriveStateActions link={link} state={state} />
        )}
      </div>
    </section>
  );
}
