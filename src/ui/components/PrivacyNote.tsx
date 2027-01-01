import { useLinkedFile } from '../linkedFileContext';
import { DrivePrivacyLink } from './DrivePrivacyLink';
import './drive.css';

/** What leaves the browser, in one sentence, and where Google Drive can be connected the page that says it in full. */
export function PrivacyNote() {
  const { drive } = useLinkedFile();
  if (!drive) {
    return <>Invoo nemá server a faktury nikam neposílá. Jen když si vyžádáš údaje z ARES, odešle se tam zadané IČO.</>;
  }
  return (
    <>
      Invoo nemá server. Faktury odcházejí jen na tvůj Google Disk, když si ho sám připojíš, a do ARES jen IČO, které
      tam hledáš. <DrivePrivacyLink text="Soukromí" />
    </>
  );
}
