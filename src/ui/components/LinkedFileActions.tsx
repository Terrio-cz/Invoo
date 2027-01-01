import { memo } from 'react';
import type { AppData } from '../../storage/appData';
import { backupText, downloadText } from '../../storage/backupFile';
import type { LinkState } from '../../storage/linkedFileState';
import type { LinkedFileSync } from '../../storage/linkedFileSync';
import type { LinkTarget } from '../../storage/linkTarget';
import type { VersionSource } from '../../storage/syncChoice';
import { todayIso } from '../clock';
import { choiceText, versionDifference, versionFileName, versionSummary } from '../linkedFileText';
import { useLinkFile } from '../useLinkFile';
import { useToast } from './Toast';
import { Unbroken } from './Unbroken';
import './linkedFile.css';

interface LinkedFileActionsProps {
  link: LinkState;
  sync: LinkedFileSync<LinkTarget>;
  /** The class of the less important buttons, which depends on the background. */
  plain: string;
}

/** Both versions of a conflict and what they differ in. */
const ConflictVersions = memo(function ConflictVersions({ local, file }: { local: AppData; file: AppData }) {
  return (
    <ul className="linked-file__versions">
      <li>
        <strong>V prohlížeči:</strong> <Unbroken text={versionSummary(local)} />
      </li>
      <li>
        <strong>V souboru:</strong> <Unbroken text={versionSummary(file)} />
      </li>
      <li>
        <strong>Liší se:</strong> <Unbroken text={versionDifference(local, file)} />
      </li>
    </ul>
  );
});

/** The buttons that lead out of a state of the linked file. */
export function LinkedFileActions({ link, sync, plain }: LinkedFileActionsProps) {
  const toast = useToast();
  const secondary = `btn ${plain} btn--sm`;

  const connect = useLinkFile(sync);

  const choose = async (choice: VersionSource) => {
    const outcome = await sync.resolve(choice);
    if (outcome) toast(choiceText(outcome, choice), outcome.result === 'applied' ? 'happy' : 'watch');
  };

  const overwrite = (name: string) => {
    if (window.confirm(`Přepsat soubor ${name} daty z prohlížeče?`)) void choose('browser');
  };

  const retry = (
    <button type="button" className="btn btn--primary btn--sm" onClick={() => void sync.retry()}>
      Zkusit znovu
    </button>
  );
  const another = (
    <button type="button" className={secondary} onClick={() => void connect('existing')}>
      Připojit jiný soubor
    </button>
  );

  switch (link.kind) {
    case 'off':
    case 'forgotten':
      return (
        <div className="linked-file__actions">
          <button
            type="button"
            // Linking a file is an advanced choice; only a forgotten link needs the user.
            className={`btn ${link.kind === 'off' ? 'btn--light' : 'btn--primary'} btn--sm`}
            onClick={() => void connect('existing')}
          >
            Připojit existující soubor
          </button>
          <button type="button" className={secondary} onClick={() => void connect('new')}>
            Založit nový soubor
          </button>
        </div>
      );
    case 'permission':
      return (
        <div className="linked-file__actions">
          <button type="button" className="btn btn--primary btn--sm" onClick={() => void sync.allow()}>
            {link.permission === 'denied' ? 'Zkusit znovu' : 'Povolit přístup'}
          </button>
        </div>
      );
    case 'conflict': {
      const download = (source: VersionSource, text: string) => downloadText(text, versionFileName(source, todayIso()));
      return (
        <>
          <ConflictVersions local={link.local} file={link.file} />
          <div className="linked-file__actions">
            <button type="button" className="btn btn--primary btn--sm" onClick={() => void choose('browser')}>
              Nechat data z prohlížeče
            </button>
            <button type="button" className="btn btn--primary btn--sm" onClick={() => void choose('file')}>
              Načíst data ze souboru
            </button>
            <button type="button" className={secondary} onClick={() => download('browser', backupText(link.local))}>
              Stáhnout verzi z prohlížeče
            </button>
            <button type="button" className={secondary} onClick={() => download('file', link.fileText)}>
              Stáhnout verzi ze souboru
            </button>
          </div>
        </>
      );
    }
    case 'problem':
      return (
        <div className="linked-file__actions">
          {link.problem === 'tooLarge' ? null : retry}
          {link.problem === 'missing' || link.problem === 'tooLarge' ? another : null}
          {link.text !== null ? (
            <button type="button" className={secondary} onClick={() => overwrite(link.name)}>
              Přepsat soubor daty z prohlížeče
            </button>
          ) : null}
        </div>
      );
    case 'unavailable':
      return <div className="linked-file__actions">{retry}</div>;
    case 'starting':
    case 'saving':
    case 'saved':
    case 'waiting':
    case 'paused':
      return null;
  }
}
