import type { AppData } from './appData';
import type { FileGaps } from './fileGaps';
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
   * `gaps`: only the file changed, and this is why it was not loaded.
   */
  | { kind: 'conflict'; name: string; local: AppData; file: AppData; fileText: string; gaps: FileGaps | null }
  /** `text` is the content of an empty or invalid file, which the user may let be overwritten. */
  | { kind: 'problem'; name: string; problem: RemoteProblem | 'write'; text: string | null }
  /** The browser storage says a file is linked, but the browser no longer has its record. */
  | { kind: 'forgotten' }
  /** The browser refuses the storage that remembers the file; `linked`: one was linked before. */
  | { kind: 'unavailable'; linked: boolean };

export interface LinkedFileSnapshot {
  link: LinkState;
  /** The version kept from the last load or choice, without its text. */
  replaced: Pick<ReplacedCopy, 'source' | 'at'> | null;
}

/** The linked file holds the data, or is just getting it. */
export function isFileSaved(link: LinkState): boolean {
  return link.kind === 'starting' || link.kind === 'saving' || link.kind === 'saved';
}
