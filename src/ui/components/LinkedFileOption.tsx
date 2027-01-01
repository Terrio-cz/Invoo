import { useState } from 'react';
import { useLinkedFile } from '../linkedFileContext';
import { LinkedFileCard } from './LinkedFileCard';
import './drive.css';

/**
 * The file on the disk in Settings. Where Google Drive can be connected it steps aside under "Další možnosti", shown
 * right away only while a file is linked or something about it is left to do. Once shown it stays so for the visit:
 * folding under the button just pressed, as "Odpojit soubor", would take the card and the keyboard focus away.
 */
export function LinkedFileOption() {
  const { support, sync, link, replaced, place, drive } = useLinkedFile();
  const unused = link.kind === 'off' || (link.kind === 'starting' && link.name === null);
  const due = place !== 'drive' && (!unused || replaced !== null);
  const [shown, setShown] = useState(due);
  if (due && !shown) setShown(true);
  const card = <LinkedFileCard support={support} sync={sync} link={link} replaced={replaced} place={place} />;
  if (!drive) return card;
  return (
    <details className="more" open={shown}>
      <summary>
        <span>
          <strong>Další možnosti</strong>
        </span>
      </summary>
      <div className="more__body">{card}</div>
    </details>
  );
}
