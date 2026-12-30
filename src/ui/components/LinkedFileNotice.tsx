import { useLinkedFile } from '../LinkedFileProvider';
import { isNoticed, linkText } from '../linkedFileText';
import { IconAlert } from './Icons';
import { useFocusAfterRemoval } from '../useFocusAfterRemoval';
import { LinkedFileActions } from './LinkedFileActions';

interface LinkedFileNoticeProps {
  /** Called when the button the user has just used disappeared with the state it belonged to. */
  onClose: () => void;
}

/** Says on every page that the linked file needs the user. The banner is never printed. */
export function LinkedFileNotice({ onClose }: LinkedFileNoticeProps) {
  const { support, sync, link } = useLinkedFile();
  const onClick = useFocusAfterRemoval(onClose);
  const { kind } = link;

  if (!sync || !isNoticed(link)) return null;
  const urgent = kind === 'conflict' || kind === 'problem' || kind === 'unavailable';
  return (
    <section className="container banner" aria-label="Připojený soubor" onClick={onClick}>
      <IconAlert size={18} />
      <div className="banner__body linked-file">
        <p className="linked-file__text" role={urgent ? 'alert' : 'status'}>
          {linkText(link, support)}
        </p>
        <LinkedFileActions link={link} sync={sync} plain="btn--outline" />
      </div>
    </section>
  );
}
