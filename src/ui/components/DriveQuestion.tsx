import { useEffect, useId, useRef, useState } from 'react';
import type { AppData } from '../../storage/appData';
import type { LinkedFileSync } from '../../storage/linkedFileSync';
import type { LinkTarget } from '../../storage/linkTarget';
import type { VersionSource } from '../../storage/syncChoice';
import { recommendedVersion } from '../../storage/versionDiff';
import { changedOnSide, choiceLoss, driveChoiceText, driveDifference, invoicesSummary } from '../driveText';
import { useToast } from './Toast';
import { Unbroken } from './Unbroken';

const TITLES: Record<VersionSource, string> = {
  file: 'Faktury z Google Disku',
  browser: 'Faktury z tohohle zařízení',
};

interface DriveQuestionProps {
  local: AppData;
  onDrive: AppData;
  sync: LinkedFileSync<LinkTarget>;
}

/** The two sets of invoices to choose from; the one that loses less comes first. */
export function DriveQuestion({ local, onDrive, sync }: DriveQuestionProps) {
  const toast = useToast();
  const id = useId();
  const [later, setLater] = useState(false);
  const choices = useRef<HTMLUListElement>(null);
  const decideNow = useRef<HTMLButtonElement>(null);
  const switched = useRef(false);
  const recommended = recommendedVersion(local, onDrive);
  const difference = driveDifference(local, onDrive);
  const changed = {
    file: changedOnSide('file', local, onDrive),
    browser: changedOnSide('browser', local, onDrive),
  };
  const order: VersionSource[] = recommended === 'file' ? ['file', 'browser'] : ['browser', 'file'];

  // The button just pressed is gone with what it belonged to: the keyboard goes on from what took its place.
  useEffect(() => {
    if (!switched.current) return;
    switched.current = false;
    (later ? decideNow.current : choices.current)?.focus();
  }, [later]);
  const decide = (postponed: boolean) => {
    switched.current = true;
    setLater(postponed);
  };

  const keep = async (choice: VersionSource) => {
    const outcome = await sync.resolve(choice);
    if (outcome) toast(driveChoiceText(outcome, choice), outcome.result === 'applied' ? 'happy' : 'watch');
  };

  if (later) {
    return (
      <div className="linked-file__actions">
        <button type="button" className="btn btn--primary btn--sm" ref={decideNow} onClick={() => decide(false)}>
          Rozhodnout teď
        </button>
      </div>
    );
  }
  return (
    <>
      <ul className="drive-choices" ref={choices} tabIndex={-1} aria-label="Faktury na výběr">
        {order.map((source) => (
          <li key={source} className={`drive-choice${source === recommended ? ' drive-choice--recommended' : ''}`}>
            <p id={`${id}-${source}`} className="drive-choice__title">
              {TITLES[source]}
            </p>
            {source === recommended ? <p className="drive-choice__mark">Doporučuju</p> : null}
            <p className="drive-choice__summary">
              <Unbroken text={invoicesSummary(source === 'file' ? onDrive : local)} />
            </p>
            {changed[source] === '' ? null : (
              <p className="drive-choice__summary">
                <Unbroken text={changed[source]} />
              </p>
            )}
            <p id={`${id}-${source}-loss`} className="drive-choice__summary">
              <Unbroken text={choiceLoss(source, local, onDrive)} />
            </p>
            <button
              type="button"
              id={`${id}-${source}-keep`}
              aria-labelledby={`${id}-${source}-keep ${id}-${source}`}
              aria-describedby={`${id}-${source}-loss`}
              className={`btn ${source === recommended ? 'btn--primary' : 'btn--outline'} btn--sm`}
              onClick={() => void keep(source)}
            >
              Nechat tyhle
            </button>
          </li>
        ))}
      </ul>
      {difference === '' ? null : (
        <p className="drive-choice__summary">
          <strong>Liší se taky:</strong> <Unbroken text={difference} />
        </p>
      )}
      <button type="button" className="btn btn--ghost btn--sm" onClick={() => decide(true)}>
        Rozhodnout později
      </button>
    </>
  );
}
