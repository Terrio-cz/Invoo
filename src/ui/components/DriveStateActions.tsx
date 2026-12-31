import type { LinkState } from '../../storage/linkedFileState';
import { useNewestVersion } from '../../pwa/updates';
import { driveChoiceText, NO_NEWER_VERSION } from '../driveText';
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
    // The new version opens the page anew.
    if (engine.isHeld()) toast('Nejdřív ulož, co máš rozepsané, a pak to zkus znovu.', 'watch');
    else if (!(await openNewest())) toast(NO_NEWER_VERSION, 'watch');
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
      return <div className="linked-file__actions">{primary('Načíst novou verzi', () => void update())}</div>;
    case 'full':
      return <div className="linked-file__actions">{primary('Zkusit znovu', () => void engine.retry())}</div>;
    default:
      return null;
  }
}
