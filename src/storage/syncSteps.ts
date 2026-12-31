import type { AppData } from './appData';
import { backupText } from './backupFile';
import type { FileProblem } from './linkedFile';
import {
  LinkedFileRecordsError,
  type LinkedFileRecord,
  type LinkedFileRecords,
  type LinkVersion,
} from './linkedFileRecords';
import type { LinkState } from './linkedFileState';
import type { LoadHolds } from './loadHolds';
import type { RemoteContent } from './syncDecision';
import type { SyncMarker } from './syncMarker';
import { isSharedWriter, join, linkedFileText, nextVector, readVector } from './syncVector';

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

/** What the record says about the data in the browser storage. */
export type KnownBase = LinkVersion & { base: string | null };

/**
 * While the marker names another base, the record says nothing: the data here may have come from anywhere, so it
 * stands at no version, and what it writes is the work of a new writer that does not follow the earlier writes.
 */
export function knownBase<H>(deps: SyncDeps<H>, record: LinkedFileRecord<H>): KnownBase {
  if (deps.marker.read() !== record.id) return { base: null, writer: deps.newId(), counter: 0, seen: {} };
  const { base, writer, counter, seen } = record;
  return { base, writer, counter, seen };
}

/**
 * Puts `data` into the file in place of the text `replaced`, as the version after all that was seen here and that
 * text; the result is that version. `changed`: the file holds something else by now and was left alone.
 */
export async function writeFile<H>(
  deps: SyncDeps<H>,
  record: LinkedFileRecord<H>,
  known: LinkVersion,
  data: AppData,
  replaced: string,
): Promise<LinkVersion | 'changed'> {
  const over = readVector(replaced);
  // Another browser writes under the id of this one: its numbers are not this one's to count on.
  const shared = isSharedWriter(join(known.seen, over), known.writer, known.counter);
  const { writer, counter } = shared ? { writer: deps.newId(), counter: 0 } : known;
  const version = { writer, counter: counter + 1, seen: nextVector(known.seen, over, writer, counter) };
  // The number is taken first: a page that dies right after the write must not give it to another content later.
  await deps.records.writeLink({ ...record, writer, counter: version.counter });
  const outcome = await deps.file.replace(record.handle, linkedFileText(data, version.seen), replaced);
  return outcome === 'changed' ? 'changed' : version;
}

/**
 * Records that file and browser both hold `data`, at `version`. The marker goes last: when only one of the two writes
 * is done, the ids differ and the base is not trusted. No marker is written beside data that is no longer stored.
 */
export async function advanceBase<H>(
  deps: SyncDeps<H>,
  record: LinkedFileRecord<H>,
  data: AppData,
  { writer, counter, seen }: LinkVersion,
): Promise<LinkState> {
  const agreed = { id: deps.newId(), base: backupText(data), savedAt: deps.now(), pending: false };
  const next = { ...record, ...agreed, writer, counter, seen };
  await deps.records.writeLink(next);
  const { state } = deps.local.read();
  if (state !== 'stored') return pausedState(deps, next.name, state);
  deps.marker.write(next.id);
  return { kind: 'saved', name: next.name, savedAt: next.savedAt };
}
