import type { AppData } from './appData';
import { parseAppData } from './appDataSchema';
import { fileGaps, type FileGaps } from './fileGaps';
import type { OwnChange } from './ownChanges';

/** What the linked file holds now; `text` is its raw content, compared again right before the file is replaced. */
export type RemoteContent =
  | { kind: 'data'; data: AppData; text: string }
  | { kind: 'empty' | 'invalid'; text: string }
  | { kind: 'newer' | 'tooLarge' | 'missing' | 'unreadable' };

export type RemoteProblem = Exclude<RemoteContent['kind'], 'data'>;

export type SyncDecision =
  /** File and browser hold the same data; `advance`: the base does not say so yet. */
  | { action: 'settle'; advance: boolean }
  | { action: 'save'; expected: string }
  | { action: 'load'; file: AppData }
  /**
   * `gaps`: only the file changed, and this is why it is not loaded. `remember`: the question is about a side without
   * any data and has to outlive its next change.
   */
  | { action: 'ask'; file: AppData; fileText: string; gaps: FileGaps | null; remember: boolean }
  | { action: 'problem'; problem: RemoteProblem; text: string | null };

export interface SyncInput {
  /** The data file and browser last had in common, as text of any schema version; null when it is not known. */
  base: string | null;
  /** What this browser changed and wrote to the file since the file last gave it data. */
  own: readonly OwnChange[];
  local: AppData;
  remote: RemoteContent;
  /** The file was made by the save picker for this link, so being empty is expected. */
  created: boolean;
  /** An earlier question about a side without any data has not been answered. */
  pending: boolean;
}

/**
 * Data as comparable text: read by the same reader as a stored text, so key order and older versions do not matter.
 * The backup date is left out, otherwise exporting a backup would count as a change of the data.
 */
export function canonicalText(data: AppData): string {
  return JSON.stringify(comparable(JSON.stringify(data)));
}

function comparable(text: string): AppData {
  return { ...parseAppData(text), lastBackupAt: null };
}

/** A base nobody can read any more says nothing about who changed what. */
function readBase(base: string | null): string | null {
  const data = base === null ? null : comparableData(base);
  return data && JSON.stringify(data);
}

/** A stored text of any schema version as data to compare; null when nobody can read it any more. */
export function comparableData(text: string): AppData | null {
  try {
    return comparable(text);
  } catch {
    return null;
  }
}

/** Nothing the user entered: such data never silently replaces the other side, as it looks the same as a loss. */
export function isBlank(data: AppData): boolean {
  return data.supplier === null && data.invoices.length === 0 && data.customers.length === 0 && data.items.length === 0;
}

/**
 * What to do with the linked file. It saves or loads only when one side alone has changed since the base, and loads
 * only a file that may be a later version of the data here: a synchronized folder keeps whichever file came last, also
 * one written without the last changes made here.
 */
export function decideSync({ base, own, local, remote, created, pending }: SyncInput): SyncDecision {
  if (remote.kind === 'empty' && created) return { action: 'save', expected: remote.text };
  if (remote.kind !== 'data') {
    return { action: 'problem', problem: remote.kind, text: 'text' in remote ? remote.text : null };
  }
  const { data: file, text: fileText } = remote;
  const save = { action: 'save', expected: fileText } as const;
  const load = { action: 'load', file } as const;
  const ask = { action: 'ask' as const, file, fileText, gaps: null, remember: false };

  const before = readBase(base);
  const localData = comparable(JSON.stringify(local));
  const fileData = comparable(JSON.stringify(file));
  const here = JSON.stringify(localData);
  const there = JSON.stringify(fileData);
  if (there === here) return { action: 'settle', advance: pending || before !== here };
  if (pending) return { ...ask, remember: true };
  if (before === null) {
    if (isBlank(local)) return load;
    return isBlank(file) ? save : ask;
  }
  if (here === before) {
    if (isBlank(file)) return { ...ask, remember: true };
    const gaps = fileGaps(localData, fileData, own);
    return gaps ? { ...ask, gaps } : load;
  }
  if (there === before) return isBlank(local) ? { ...ask, remember: true } : save;
  return ask;
}

/** The file's data to load, with the later of both backup dates: a backup taken here still counts. */
export function withLaterBackupDate(file: AppData, local: AppData): AppData {
  const later = (local.lastBackupAt ?? '') > (file.lastBackupAt ?? '');
  return later ? { ...file, lastBackupAt: local.lastBackupAt } : file;
}
