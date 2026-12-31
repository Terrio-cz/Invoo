import { emptyAppData, type AppData } from './appData';
import { backupText } from './backupFile';
import type { FileProblem } from './linkedFile';
import { LinkedFileRecordsError, type LinkedFileRecord, type LinkedFileRecords } from './linkedFileRecords';
import type { LinkState } from './linkedFileState';
import type { LoadHolds } from './loadHolds';
import { withOwnChanges, type OwnChange } from './ownChanges';
import { comparableData, type RemoteContent } from './syncDecision';
import type { SyncMarker } from './syncMarker';

/** The data of this browser, always as its storage holds it at the moment of the call. */
export interface LocalData {
  read(): {
    data: AppData;
    /** See storedState: unless `stored`, the file is neither written nor loaded. */
    state: 'stored' | 'gone' | 'unsaved';
  };
  /** Replaces the data; false when the browser refused to store it. */
  restore(data: AppData): boolean;
}

/** Access to the linked file. */
export interface FileAccess<H> {
  permission(handle: H): Promise<PermissionState>;
  read(handle: H): Promise<RemoteContent>;
  replace(handle: H, text: string, expected: string): Promise<'written' | 'changed'>;
  problem(error: unknown): FileProblem;
}

export interface SyncDeps<H> {
  local: LocalData;
  file: FileAccess<H>;
  records: LinkedFileRecords<H>;
  marker: SyncMarker;
  holds: LoadHolds;
  /** Now, ISO date and time. */
  now: () => string;
  newId: () => string;
}

/**
 * Runs `step` on the linked file when there is one, the browser storage holds the data and the permission is granted.
 * Anything else, and anything the step throws, comes back as the state to show.
 */
export async function withLinkedFile<H>(
  deps: SyncDeps<H>,
  step: (record: LinkedFileRecord<H>) => Promise<LinkState>,
): Promise<LinkState> {
  let record: LinkedFileRecord<H> | null;
  try {
    record = await deps.records.readLink();
  } catch {
    return { kind: 'unavailable', linked: deps.marker.read() !== null };
  }
  if (record === null) return { kind: deps.marker.read() === null ? 'off' : 'forgotten' };
  const { name, handle } = record;
  const { state } = deps.local.read();
  if (state !== 'stored') return pausedState(deps, name, state);
  try {
    const permission = await deps.file.permission(handle);
    return permission === 'granted' ? await step(record) : { kind: 'permission', name, permission };
  } catch (error) {
    if (error instanceof LinkedFileRecordsError) return { kind: 'unavailable', linked: true };
    return failure(deps, record, error);
  }
}

/** The marker says what the stored data descends from, so it goes with that data. */
export function pausedState<H>(deps: SyncDeps<H>, name: string, state: 'gone' | 'unsaved'): LinkState {
  if (state === 'gone') deps.marker.remove();
  return { kind: 'paused', name, gone: state === 'gone' };
}

async function failure<H>(deps: SyncDeps<H>, record: LinkedFileRecord<H>, error: unknown): Promise<LinkState> {
  const { name, handle } = record;
  const problem = deps.file.problem(error);
  if (problem === 'missing') return { kind: 'problem', name, problem, text: null };
  if (problem === 'permission') {
    const permission = await deps.file.permission(handle).catch(() => 'prompt' as const);
    if (permission !== 'granted') return { kind: 'permission', name, permission };
  }
  return { kind: 'problem', name, problem: 'write', text: null };
}

/** What the record knows about the data in the browser storage: nothing while the marker names another base. */
export interface KnownBase {
  base: string | null;
  own: OwnChange[];
}

export function knownBase<H>(deps: SyncDeps<H>, record: LinkedFileRecord<H>): KnownBase {
  if (deps.marker.read() !== record.id) return { base: null, own: [] };
  // A record stored before this field existed has none.
  return { base: record.base, own: record.own ?? [] };
}

/**
 * What is this browser's own once it has put `data` into the file: what it wrote before, and what `data` changes
 * against the base. Without a readable base nothing in the data is known to be anywhere else.
 */
export function ownAfterWrite({ base, own }: KnownBase, data: AppData): OwnChange[] {
  const before = (base === null ? null : comparableData(base)) ?? emptyAppData();
  return withOwnChanges(own, before, comparableData(JSON.stringify(data)) ?? data);
}

/**
 * Records that file and browser both hold `data`; `own` as the record is to keep it, nothing when the file gave the
 * data. The marker goes last: when only one of the two writes is done, the ids differ and the base is not trusted. No
 * marker is written beside data that is no longer stored.
 */
export async function advanceBase<H>(
  deps: SyncDeps<H>,
  record: LinkedFileRecord<H>,
  data: AppData,
  own: OwnChange[],
): Promise<LinkState> {
  const next = { ...record, id: deps.newId(), base: backupText(data), savedAt: deps.now(), own, pending: false };
  await deps.records.writeLink(next);
  const { state } = deps.local.read();
  if (state !== 'stored') return pausedState(deps, next.name, state);
  deps.marker.write(next.id);
  return { kind: 'saved', name: next.name, savedAt: next.savedAt };
}
