import type { AppData } from './appData';
import { parseAppData } from './appDataSchema';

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
  | { action: 'load' | 'ask'; file: AppData; fileText: string }
  | { action: 'problem'; problem: RemoteProblem; text: string | null };

export interface SyncInput {
  /** The data file and browser last had in common, as text of any schema version; null when it is not known. */
  base: string | null;
  local: AppData;
  remote: RemoteContent;
  /** The file was made by the save picker for this link, so being empty is expected. */
  created: boolean;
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

/** What to do with the linked file. It saves or loads only when one side alone has changed since the base. */
export function decideSync({ base, local, remote, created }: SyncInput): SyncDecision {
  if (remote.kind === 'empty' && created) return { action: 'save', expected: remote.text };
  if (remote.kind !== 'data') {
    return { action: 'problem', problem: remote.kind, text: 'text' in remote ? remote.text : null };
  }
  const { data: file, text: fileText } = remote;
  const save = { action: 'save', expected: fileText } as const;
  const load = { action: 'load', file, fileText } as const;
  const ask = { action: 'ask', file, fileText } as const;

  const before = readBase(base);
  const here = canonicalText(local);
  const there = canonicalText(file);
  if (there === here) return { action: 'settle', advance: before !== here };
  if (before === null) {
    if (isBlank(local)) return load;
    return isBlank(file) ? save : ask;
  }
  if (here === before) return isBlank(file) ? ask : load;
  if (there === before) return isBlank(local) ? ask : save;
  return ask;
}

/** The file's data to load, with the later of both backup dates: a backup taken here still counts. */
export function withLaterBackupDate(file: AppData, local: AppData): AppData {
  const later = (local.lastBackupAt ?? '') > (file.lastBackupAt ?? '');
  return later ? { ...file, lastBackupAt: local.lastBackupAt } : file;
}
