import { useRef } from 'react';
import type { FileAccessSupport } from '../../storage/fileSystemAccess';
import type { LinkedFileSnapshot } from '../../storage/linkedFileState';
import type { LinkedFileSync } from '../../storage/linkedFileSync';
import { dayOf, isNoticed, linkText } from '../linkedFileText';
import { useFocusAfterRemoval } from '../useFocusAfterRemoval';
import { IconFile } from './Icons';
import { LinkedFileActions } from './LinkedFileActions';
import { useToast } from './Toast';
import { Unbroken } from './Unbroken';

interface LinkedFileCardProps extends LinkedFileSnapshot {
  support: FileAccessSupport;
  sync: LinkedFileSync<FileSystemFileHandle> | null;
}

/** The linked file in Settings: linking, its state, and the version the last load or choice replaced. */
export function LinkedFileCard({ support, sync, link, replaced }: LinkedFileCardProps) {
  const toast = useToast();
  const title = useRef<HTMLHeadingElement>(null);
  const onClick = useFocusAfterRemoval(() => title.current?.focus({ preventScroll: true }));
  const linked = link.kind === 'forgotten' || ('name' in link && link.name !== null);

  const download = async () => {
    if (!(await sync?.downloadReplaced())) toast('Nahrazená verze už v prohlížeči není.');
  };
  const drop = async () => {
    if (!window.confirm('Odstranit nahrazenou verzi dat z tohoto prohlížeče?')) return;
    if (!(await sync?.dropReplaced())) toast('Nahrazenou verzi se nepodařilo odstranit. Zkus to znovu.');
  };

  return (
    <section className="card linked-file" aria-labelledby="linked-file-title" onClick={onClick}>
      <h2 className="card__title" id="linked-file-title" ref={title} tabIndex={-1}>
        <IconFile />
        Připojený soubor
      </h2>
      {/* What the notice at the top of the page announces is not announced twice. */}
      <p className="linked-file__text" role={isNoticed(link) ? undefined : 'status'}>
        <Unbroken text={linkText(link, support)} />
      </p>
      {sync ? <LinkedFileActions link={link} sync={sync} plain="btn--outline" /> : null}
      {(link.kind === 'off' || link.kind === 'forgotten') && sync ? (
        <p className="field__hint">
          Soubor, který už máš, připoj přes Připojit existující soubor. Při zakládání nového by se přepsal.
        </p>
      ) : null}
      {linked && sync ? (
        <button type="button" className="btn btn--outline btn--sm" onClick={() => void sync.unlink()}>
          Odpojit soubor
        </button>
      ) : null}
      {replaced ? (
        <div className="linked-file__replaced">
          <p>Nahrazená verze dat z {dayOf(replaced.at)}</p>
          <div className="linked-file__actions">
            <button type="button" className="btn btn--outline btn--sm" onClick={() => void download()}>
              Stáhnout
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => void drop()}>
              Odstranit z prohlížeče
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
