import type { LinkedFileSync } from '../../storage/linkedFileSync';
import type { LinkTarget } from '../../storage/linkTarget';
import { dayOf } from '../linkedFileText';
import { useToast } from './Toast';
import './linkedFile.css';

interface ReplacedVersionProps {
  title: string;
  /** When it was replaced, ISO date and time. */
  at: string;
  sync: LinkedFileSync<LinkTarget>;
}

/** The version the last load or choice replaced, to download or to remove. */
export function ReplacedVersion({ title, at, sync }: ReplacedVersionProps) {
  const toast = useToast();
  const download = async () => {
    if (!(await sync.downloadReplaced())) toast('Nahrazená verze už v prohlížeči není.');
  };
  const drop = async () => {
    if (!window.confirm('Odstranit nahrazenou verzi dat z tohoto prohlížeče?')) return;
    if (!(await sync.dropReplaced())) toast('Nahrazenou verzi se nepodařilo odstranit. Zkus to znovu.');
  };
  return (
    <div className="linked-file__replaced">
      <p>
        {title} z {dayOf(at)}
      </p>
      <div className="linked-file__actions">
        <button type="button" className="btn btn--outline btn--sm" onClick={() => void download()}>
          Stáhnout
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => void drop()}>
          Odstranit z prohlížeče
        </button>
      </div>
    </div>
  );
}
