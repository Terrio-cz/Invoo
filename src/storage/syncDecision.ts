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
  | { action: 'load'; file: AppData }
  /**
   * `missing`: numbers of the invoices whose absence in the file is the only reason to ask. `remember`: the question
   * is about a side without any data and has to outlive its next change.
   */
  | { action: 'ask'; file: AppData; fileText: string; missing: string[]; remember: boolean }
  | { action: 'problem'; problem: RemoteProblem; text: string | null };

export interface SyncInput {
  /** The data file and browser last had in common, as text of any schema version; null when it is not known. */
  base: string | null;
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

/** Numbers of the invoices the file lacks: deleted elsewhere, or the file was overwritten by one without them. */
function missingInvoices(local: AppData, file: AppData): string[] {
  const ids = new Set(file.invoices.map((invoice) => invoice.id));
  return local.invoices.filter((invoice) => !ids.has(invoice.id)).map((invoice) => invoice.number);
}

/** What to do with the linked file. It saves or loads only when one side alone has changed since the base. */
export function decideSync({ base, local, remote, created, pending }: SyncInput): SyncDecision {
  if (remote.kind === 'empty' && created) return { action: 'save', expected: remote.text };
  if (remote.kind !== 'data') {
    return { action: 'problem', problem: remote.kind, text: 'text' in remote ? remote.text : null };
  }
  const { data: file, text: fileText } = remote;
  const save = { action: 'save', expected: fileText } as const;
  const load = { action: 'load', file } as const;
  const ask = { action: 'ask' as const, file, fileText, missing: [], remember: false };

  const before = readBase(base);
  const here = canonicalText(local);
  const there = canonicalText(file);
  if (there === here) return { action: 'settle', advance: pending || before !== here };
  if (pending) return { ...ask, remember: true };
  if (before === null) {
    if (isBlank(local)) return load;
    return isBlank(file) ? save : ask;
  }
  if (here === before) {
    if (isBlank(file)) return { ...ask, remember: true };
    const missing = missingInvoices(local, file);
    return missing.length > 0 ? { ...ask, missing } : load;
  }
  if (there === before) return isBlank(local) ? { ...ask, remember: true } : save;
  return ask;
}

/** The file's data to load, with the later of both backup dates: a backup taken here still counts. */
export function withLaterBackupDate(file: AppData, local: AppData): AppData {
  const later = (local.lastBackupAt ?? '') > (file.lastBackupAt ?? '');
  return later ? { ...file, lastBackupAt: local.lastBackupAt } : file;
}
