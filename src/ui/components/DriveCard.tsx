import { useRef } from 'react';
import { DRIVE_CONNECT, DRIVE_OFFER, driveText, isDriveNoticed } from '../driveText';
import { useLinkedFile } from '../linkedFileContext';
import { useDriveActions } from '../useDriveActions';
import { useFocusAfterRemoval } from '../useFocusAfterRemoval';
import { DrivePrivacyLink } from './DrivePrivacyLink';
import { DriveStateActions } from './DriveStateActions';
import { IconShield } from './Icons';
import { ReplacedVersion } from './ReplacedVersion';
import { Unbroken } from './Unbroken';
import './drive.css';

/**
 * Google Drive in Settings: the offer to connect it, or how it is with the invoices there. `quiet`: the page has a
 * highlighted step of its own right now.
 */
export function DriveCard({ quiet = false }: { quiet?: boolean }) {
  const { drive, engine, link, place, savedAt, email, replaced } = useLinkedFile();
  const actions = useDriveActions();
  const title = useRef<HTMLHeadingElement>(null);
  const onClick = useFocusAfterRemoval(() => title.current?.focus({ preventScroll: true }));
  if (!drive || !actions || !engine) return null;
  const { state, online } = drive;
  const connected = place === 'drive';
  const idle = state.phase === 'idle';

  return (
    <section className="panel linked-file" aria-labelledby="drive-title" onClick={onClick}>
      <h2 id="drive-title" ref={title} tabIndex={-1}>
        <IconShield />
        Google Disk
      </h2>
      {connected || !idle ? (
        // What the notice at the top of the page announces is not announced twice.
        <p className="linked-file__text" role={isDriveNoticed({ link, state }) || !connected ? undefined : 'status'}>
          {driveText({ link, savedAt, email, state, online })}
        </p>
      ) : (
        <p className="linked-file__text">{DRIVE_OFFER}</p>
      )}
      {connected ? <DriveStateActions link={link} state={state} /> : null}
      {!connected && idle ? (
        <button type="button" className={`btn ${quiet ? 'btn--light' : 'btn--primary'}`} onClick={actions.connect}>
          {DRIVE_CONNECT}
        </button>
      ) : null}
      {!connected && 'name' in link && link.name !== null ? (
        <p className="field__hint">
          <Unbroken
            text={`Teď se ukládají do souboru ${link.name}. Pak už se tam ukládat nebudou, soubor ti zůstane.`}
          />
        </p>
      ) : null}
      <DrivePrivacyLink />
      {connected && idle ? (
        <button type="button" className="btn btn--outline btn--sm" onClick={actions.disconnect}>
          Odpojit Google Disk
        </button>
      ) : null}
      {connected && replaced ? <ReplacedVersion place="drive" at={replaced.at} sync={engine} /> : null}
    </section>
  );
}
