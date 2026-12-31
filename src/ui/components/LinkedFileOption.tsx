import { useLinkedFile } from '../linkedFileContext';
import { LinkedFileCard } from './LinkedFileCard';
import './drive.css';

/**
 * The file on the disk in Settings. Where Google Drive can be connected it steps aside under "Další možnosti", shown
 * right away only while a file is linked or something about it is left to do.
 */
export function LinkedFileOption() {
  const { support, sync, link, replaced, place, drive } = useLinkedFile();
  const card = <LinkedFileCard support={support} sync={sync} link={link} replaced={replaced} place={place} />;
  if (!drive) return card;
  const unused = link.kind === 'off' || (link.kind === 'starting' && link.name === null);
  return (
    <details className="drive-more" open={place !== 'drive' && (!unused || replaced !== null)}>
      <summary>Další možnosti</summary>
      {card}
    </details>
  );
}
