import { useLinkedFile, type DriveUi } from '../LinkedFileProvider';
import { DRIVE_CONNECT, DRIVE_FINISHING, DRIVE_FORGOTTEN, driveText, isDriveNoticed } from '../driveText';
import { useDriveActions } from '../useDriveActions';
import { useFocusAfterRemoval } from '../useFocusAfterRemoval';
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
  const { link, savedAt, email, place } = useLinkedFile();
  const actions = useDriveActions();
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
          </div>
        ) : (
          <DriveStateActions link={link} state={state} />
        )}
      </div>
    </section>
  );
}
