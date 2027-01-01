import { useRef } from 'react';
import type { FileAccessSupport } from '../../storage/fileSystemAccess';
import type { LinkedFileSnapshot, LinkPlace } from '../../storage/linkedFileState';
import type { LinkedFileSync } from '../../storage/linkedFileSync';
import type { LinkTarget } from '../../storage/linkTarget';
import { isNoticed, linkText } from '../linkedFileText';
import { useFocusAfterRemoval } from '../useFocusAfterRemoval';
import { IconFile } from './Icons';
import { LinkedFileActions } from './LinkedFileActions';
import { ReplacedVersion } from './ReplacedVersion';
import { Unbroken } from './Unbroken';

interface LinkedFileCardProps extends Pick<LinkedFileSnapshot, 'link' | 'replaced'> {
  support: FileAccessSupport;
  sync: LinkedFileSync<LinkTarget> | null;
  /** With Google Drive connected there is nothing to link here. */
  place?: LinkPlace | null;
}

/** The linked file in Settings: linking, its state, and the version the last load or choice replaced. */
export function LinkedFileCard({ support, sync, link, replaced, place = null }: LinkedFileCardProps) {
  const title = useRef<HTMLHeadingElement>(null);
  const onClick = useFocusAfterRemoval(() => title.current?.focus({ preventScroll: true }));
  const linked = link.kind === 'forgotten' || ('name' in link && link.name !== null);

  if (place === 'drive') {
    return (
      <section className="card linked-file" aria-labelledby="linked-file-title">
        <h2 className="card__title" id="linked-file-title">
          <IconFile />
          Připojený soubor
        </h2>
        <p className="linked-file__text">
          Faktury se ukládají na Google Disk. Kdybys je chtěl ukládat radši do souboru, nejdřív Google Disk odpoj.
        </p>
      </section>
    );
  }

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
      {replaced && sync ? <ReplacedVersion place="file" at={replaced.at} sync={sync} /> : null}
    </section>
  );
}
