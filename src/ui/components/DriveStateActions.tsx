import { useState } from 'react';
import type { LinkState } from '../../storage/linkedFileState';
import { useNewestVersion } from '../../pwa/updates';
import { driveChoiceText, NO_NEWER_VERSION, SAVE_FIRST } from '../driveText';
import { useLinkedFile, type DriveUi } from '../linkedFileContext';
import { useDriveActions } from '../useDriveActions';
import { DriveQuestion } from './DriveQuestion';
import { useToast } from './Toast';

interface DriveStateActionsProps {
  link: LinkState;
  state: DriveUi['state'];
}

/** What leads out of a state of the connected Google Drive; nothing where it passes by itself. */
export function DriveStateActions({ link, state }: DriveStateActionsProps) {
  const { engine } = useLinkedFile();
  const actions = useDriveActions();
  const toast = useToast();
  const openNewest = useNewestVersion();
  const [updating, setUpdating] = useState(false);
  if (!actions || !engine || state.phase !== 'idle') return null;

  const primary = (text: string, onClick: () => void) => (
    <button type="button" className="btn btn--primary btn--sm" onClick={onClick}>
      {text}
    </button>
  );
  const replaceDamaged = async () => {
    const outcome = await engine.resolve('browser');
    if (outcome) toast(driveChoiceText(outcome, 'browser'), outcome.result === 'applied' ? 'happy' : 'watch');
  };

  const update = async () => {
    setUpdating(true);
    // The new version opens the page anew, which takes away what is typed in an open form.
    const outcome = await openNewest(() => !engine.isHeld());
    if (outcome === 'opened') return;
    setUpdating(false);
    toast(outcome === 'held' ? SAVE_FIRST : NO_NEWER_VERSION, 'watch');
  };

  if (state.other) {
    return (
      <div className="linked-file__actions">
        {primary('Přihlásit se znovu', actions.connect)}
        <button type="button" className="btn btn--outline btn--sm" onClick={actions.takeOtherAccount}>
          Použít tenhle účet
        </button>
      </div>
    );
  }
  if (link.kind === 'permission' && state.needsUser) {
    return <div className="linked-file__actions">{primary('Přihlásit se znovu', actions.connect)}</div>;
  }
  if (link.kind === 'conflict') return <DriveQuestion local={link.local} onDrive={link.file} sync={engine} />;
  if (link.kind === 'unavailable') {
    return <div className="linked-file__actions">{primary('Zkusit znovu', () => void engine.retry())}</div>;
  }
  if (link.kind !== 'problem') return null;
  switch (link.problem) {
    case 'missing':
      return <div className="linked-file__actions">{primary('Uložit je tam znovu', actions.saveAgain)}</div>;
    case 'empty':
    case 'invalid':
      return <div className="linked-file__actions">{primary('Uložit je tam znovu', () => void replaceDamaged())}</div>;
    case 'newer':
      return (
        <div className="linked-file__actions">
          <button type="button" className="btn btn--primary btn--sm" disabled={updating} onClick={() => void update()}>
            {updating ? 'Načítám novou verzi…' : 'Načíst novou verzi'}
          </button>
        </div>
      );
    case 'full':
      return <div className="linked-file__actions">{primary('Zkusit znovu', () => void engine.retry())}</div>;
    default:
      return null;
  }
}
