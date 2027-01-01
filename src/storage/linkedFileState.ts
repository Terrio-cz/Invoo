import type { AppData } from './appData';
import type { ReplacedCopy } from './linkedFileRecords';
import type { RemoteProblem } from './syncDecision';

/** What the user sees of the linked file. */
export type LinkState =
  | { kind: 'off' }
  /** `name` is null until the browser says whether a file is linked. */
  | { kind: 'starting'; name: string | null }
  | { kind: 'saving'; name: string }
  | { kind: 'saved'; name: string; savedAt: string | null }
  /** The file is newer, and a form opened on the current data has to be closed first. */
  | { kind: 'waiting'; name: string }
  /** The browser storage does not hold the data, so the file must not follow it; `gone`: it was removed there. */
  | { kind: 'paused'; name: string; gone: boolean }
  | { kind: 'permission'; name: string; permission: 'prompt' | 'denied' }
  /**
   * Both versions as they are shown; a choice applies only while they still are what file and browser hold.
   * `foreign`: only the file changed, but it does not follow the version here.
   */
  | { kind: 'conflict'; name: string; local: AppData; file: AppData; fileText: string; foreign: boolean }
  /** `text` is the content of an empty or invalid file, which the user may let be overwritten. */
  | { kind: 'problem'; name: string; problem: RemoteProblem | 'write' | 'offline' | 'full'; text: string | null }
  /** The browser storage says a file is linked, but the browser no longer has its record. */
  | { kind: 'forgotten' }
  /** The browser refuses the storage that remembers the file; `linked`: one was linked before. */
  | { kind: 'unavailable'; linked: boolean };

/** What a link leads to: a file on the disk, or the file on the user's Google Drive. */
export type LinkPlace = 'file' | 'drive';

export interface LinkedFileSnapshot {
  link: LinkState;
  /** Null while nothing is linked, or it is not known yet. */
  place: LinkPlace | null;
  /** The account the file on Google Drive is in; null when there is none, or Google does not say. */
  email: string | null;
  /** When file and browser last held the same data, in every state; ISO date and time. */
  savedAt: string | null;
  /** The version kept from the last load or choice, without its text. */
  replaced: Pick<ReplacedCopy, 'source' | 'at'> | null;
}

const DAY_MS = 86_400_000;
const DRIVE_DAYS = 7;

/**
 * The linked file holds the data, or is just getting it, so it does the work of a backup. Google Drive catches up by
 * itself after a while without the internet, so there a few days make no difference.
 */
export function isFileSaved({ link, place, savedAt }: LinkedFileSnapshot, now: Date): boolean {
  if (link.kind === 'starting' || link.kind === 'saving' || link.kind === 'saved') return true;
  if (place !== 'drive' || savedAt === null) return false;
  const days = (now.getTime() - Date.parse(savedAt)) / DAY_MS;
  // Further ahead than time-zone travel is a wrong date, which would keep the reminder silent for good.
  return days > -1 && days < DRIVE_DAYS;
}
