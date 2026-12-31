import type { AppData } from './appData';
import { parseAppData } from './appDataSchema';
import { covers, isSharedWriter, join, readVector, versionOf, type SyncVector } from './syncVector';

/** What the linked file holds now; `text` is its raw content, compared again right before the file is replaced. */
export type RemoteContent =
  | { kind: 'data'; data: AppData; text: string }
  | { kind: 'empty' | 'invalid'; text: string }
  | { kind: 'newer' | 'tooLarge' | 'missing' | 'unreadable' };

export type RemoteProblem = Exclude<RemoteContent['kind'], 'data'>;

export type SyncDecision =
  /** File and browser hold the same data, at the version `seen`; `advance`: the record does not say so yet. */
  | { action: 'settle'; advance: boolean; seen: SyncVector }
  | { action: 'save'; expected: string }
  /** `seen`: the version of the file. */
  | { action: 'load'; file: AppData; seen: SyncVector }
  /**
   * `foreign`: only the file changed, but it does not follow the version here. `remember`: the question is about a
   * side without any data and has to outlive its next change.
   */
  | { action: 'ask'; file: AppData; fileText: string; foreign: boolean; remember: boolean }
  | { action: 'problem'; problem: RemoteProblem; text: string | null };

export interface SyncInput {
  /** The data file and browser last had in common, as text of any schema version; null when it is not known. */
  base: string | null;
  /** The version of the file the base is; empty when the base is not known. */
  seen: SyncVector;
  /** The writer id of this link and the number of its last write. */
  writer: string;
  counter: number;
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
  return comparable(JSON.stringify(data));
}

function comparable(text: string): string {
  return JSON.stringify({ ...parseAppData(text), lastBackupAt: null });
}

/** A base nobody can read any more says nothing about who changed what. */
function readBase(base: string | null): string | null {
  if (base === null) return null;
  try {
    return comparable(base);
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
 * only a file that follows the version here (syncVector.ts).
 */
export function decideSync({ base, seen, writer, counter, local, remote, created, pending }: SyncInput): SyncDecision {
  if (remote.kind === 'empty' && created) return { action: 'save', expected: remote.text };
  if (remote.kind !== 'data') {
    return { action: 'problem', problem: remote.kind, text: 'text' in remote ? remote.text : null };
  }
  const { data: file, text: fileText } = remote;
  const save = { action: 'save', expected: fileText } as const;
  const ask = { action: 'ask' as const, file, fileText, foreign: false, remember: false };

  const before = readBase(base);
  const here = canonicalText(local);
  const there = canonicalText(file);
  const vector = readVector(fileText);
  if (there === here) {
    const agreed = versionOf(join(seen, vector), there);
    return { action: 'settle', advance: pending || before !== here || !covers(seen, agreed), seen: agreed };
  }
  if (pending) return { ...ask, remember: true };
  if (before === null) {
    if (isBlank(local)) return { action: 'load', file, seen: versionOf(vector, there) };
    return isBlank(file) ? save : ask;
  }
  if (here === before) {
    if (isBlank(file)) return { ...ask, remember: true };
    // Equal vectors with another content, a file behind, beside, or without a vector: not a later version. Nor is
    // one that only seems to follow, because another browser writes under the id of this one.
    const follows = vector !== null && covers(vector, seen) && !covers(seen, vector);
    const loads = follows && !isSharedWriter(vector, writer, counter);
    return loads ? { action: 'load', file, seen: vector } : { ...ask, foreign: true };
  }
  if (there === before) return isBlank(local) ? { ...ask, remember: true } : save;
  return ask;
}

/** The file's data to load, with the later of both backup dates: a backup taken here still counts. */
export function withLaterBackupDate(file: AppData, local: AppData): AppData {
  const later = (local.lastBackupAt ?? '') > (file.lastBackupAt ?? '');
  return later ? { ...file, lastBackupAt: local.lastBackupAt } : file;
}
