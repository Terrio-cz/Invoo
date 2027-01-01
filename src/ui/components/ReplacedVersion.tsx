import type { LinkPlace } from '../../storage/linkedFileState';
import type { LinkedFileSync } from '../../storage/linkedFileSync';
import type { LinkTarget } from '../../storage/linkTarget';
import { dayOf } from '../linkedFileText';
import { useToast } from './Toast';
import './linkedFile.css';

const TEXTS = {
  file: {
    title: 'Nahrazená verze dat',
    gone: 'Nahrazená verze už v prohlížeči není.',
    confirm: 'Odstranit nahrazenou verzi dat z tohoto prohlížeče?',
    refused: 'Nahrazenou verzi se nepodařilo odstranit. Zkus to znovu.',
    drop: 'Odstranit z prohlížeče',
  },
  drive: {
    title: 'Nahrazené faktury',
    gone: 'Nahrazené faktury už tady nejsou.',
    confirm: 'Smazat nahrazené faktury z tohohle zařízení?',
    refused: 'Nahrazené faktury se nepodařilo smazat. Zkus to znovu.',
    drop: 'Smazat',
  },
} satisfies Record<LinkPlace, unknown>;

interface ReplacedVersionProps {
  place: LinkPlace;
  /** When it was replaced, ISO date and time. */
  at: string;
  sync: LinkedFileSync<LinkTarget>;
}

/** The version the last load or choice replaced, to download or to remove. */
export function ReplacedVersion({ place, at, sync }: ReplacedVersionProps) {
  const toast = useToast();
  const texts = TEXTS[place];
  const download = async () => {
    if (!(await sync.downloadReplaced())) toast(texts.gone);
  };
  const drop = async () => {
    if (!window.confirm(texts.confirm)) return;
    if (!(await sync.dropReplaced())) toast(texts.refused);
  };
  return (
    <div className="linked-file__replaced">
      <p>
        {texts.title} z {dayOf(at)}
      </p>
      <div className="linked-file__actions">
        <button type="button" className="btn btn--outline btn--sm" onClick={() => void download()}>
          Stáhnout
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => void drop()}>
          {texts.drop}
        </button>
      </div>
    </div>
  );
}
