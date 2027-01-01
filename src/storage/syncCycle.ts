import type { AppData } from './appData';
import { backupText } from './backupFile';
import type { LinkedFileRecord } from './linkedFileRecords';
import type { LinkState } from './linkedFileState';
import { decideSync, isBlank, withLaterBackupDate, type SyncDecision } from './syncDecision';
import {
  advanceBase,
  confirmSent,
  knownBase,
  newLink,
  pausedState,
  withLinkedFile,
  writeFile,
  type KnownBase,
  type SyncDeps,
} from './syncSteps';

export interface CycleInput {
  /** The id of a link whose file the save picker has just made. */
  createdId: string | null;
  /** Whether a form opened on the current data holds loads back in this tab. */
  held: () => boolean;
  onSaving: (name: string) => void;
}

export interface CycleResult {
  link: LinkState;
  /** The data of the file replaced the data here. */
  loaded: boolean;
  /** False when the question is asked only because the base is unknown. */
  baseKnown: boolean;
}

// The file or the data may change under a cycle; it then starts over, but not forever.
const ATTEMPTS = 5;

type StepResult = LinkState | 'again';

/** One look at the linked file and what follows from it; the caller holds the lock shared by all tabs. */
export async function runCycle<H extends { name: string }>(deps: SyncDeps<H>, input: CycleInput): Promise<CycleResult> {
  let loaded = false;
  let baseKnown = false;

  async function save(
    record: LinkedFileRecord<H>,
    data: AppData,
    known: KnownBase,
    expected: string,
  ): Promise<StepResult> {
    input.onSaving(record.name);
    const version = await writeFile(deps, record, known, data, expected);
    return version === 'changed' ? 'again' : advanceBase(deps, record, data, version);
  }

  async function load(
    record: LinkedFileRecord<H>,
    data: AppData,
    known: KnownBase,
    { file, seen }: SyncDecision & { action: 'load' },
  ): Promise<StepResult> {
    if (!isBlank(data)) {
      await deps.records.writeReplaced({ text: backupText(data), source: 'browser', at: deps.now() });
    }
    // From here to the restore nothing waits, so what is checked is what gets replaced.
    const now = deps.local.read();
    if (now.state !== 'stored') return pausedState(deps, record.name, now.state);
    if (now.data !== data) return 'again';
    if (input.held()) return { kind: 'waiting', name: record.name };
    // A refused write leaves the base alone: the next start then loads the file again instead of saving old data.
    if (!deps.local.restore(withLaterBackupDate(file, data))) return pausedState(deps, record.name, 'unsaved');
    loaded = true;
    return advanceBase(deps, record, file, { ...known, seen });
  }

  /**
   * The link leads to another file from now on. Nothing is known about how that one relates to the data here, so the
   * two are compared as with a file just linked; the file left behind stays as it is.
   */
  async function followed(record: LinkedFileRecord<H>): Promise<LinkedFileRecord<H>> {
    const handle = (await deps.file.follow?.(record.handle)) ?? record.handle;
    if (handle === record.handle) return record;
    const next = newLink(handle, deps.newId);
    await deps.records.writeLink(next);
    deps.marker.remove();
    return next;
  }

  async function attempt(linked: LinkedFileRecord<H>): Promise<StepResult> {
    const { name } = linked;
    const remote = await deps.file.read(linked.handle);
    const { data, state } = deps.local.read();
    if (state !== 'stored') return pausedState(deps, name, state);
    const record = (await confirmSent(deps, linked, remote)) ?? linked;
    const known = knownBase(deps, record);
    baseKnown = known.base !== null;
    const created = record.base === null && record.id === input.createdId;
    const decision = decideSync({ ...known, local: data, remote, created, pending: record.pending });
    switch (decision.action) {
      case 'settle':
        if (!decision.advance) return { kind: 'saved', name, savedAt: record.savedAt };
        return advanceBase(deps, record, data, { ...known, seen: decision.seen });
      case 'save':
        return save(record, data, known, decision.expected);
      case 'load':
        return (await deps.holds.whileFree(() => load(record, data, known, decision))) ?? { kind: 'waiting', name };
      case 'ask': {
        if (decision.remember && !record.pending) await deps.records.writeLink({ ...record, pending: true });
        const { file, fileText, foreign } = decision;
        return { kind: 'conflict', name, local: data, file, fileText, foreign };
      }
      case 'problem':
        return { kind: 'problem', name, problem: decision.problem, text: decision.text };
    }
  }

  const link = await withLinkedFile(deps, async (linked) => {
    let record = await followed(linked);
    for (let i = 0; i < ATTEMPTS; i += 1) {
      const result = await attempt(record);
      if (result === 'again') {
        record = (await deps.records.readLink()) ?? record;
        continue;
      }
      const lost = result.kind === 'problem' && result.problem === 'missing';
      const next = lost ? await followed(record) : record;
      if (next === record) return result;
      record = next;
    }
    return { kind: 'problem', name: record.name, problem: 'write', text: null };
  });
  return { link, loaded, baseKnown };
}
