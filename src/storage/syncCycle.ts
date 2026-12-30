import type { AppData } from './appData';
import { backupText } from './backupFile';
import type { LinkedFileRecord } from './linkedFileRecords';
import type { LinkState } from './linkedFileState';
import { decideSync, isBlank, withLaterBackupDate, type SyncDecision } from './syncDecision';
import { advanceBase, pausedState, withLinkedFile, type SyncDeps } from './syncSteps';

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
export async function runCycle<H>(deps: SyncDeps<H>, input: CycleInput): Promise<CycleResult> {
  let loaded = false;
  let baseKnown = false;

  async function save(
    record: LinkedFileRecord<H>,
    data: AppData,
    decision: SyncDecision & { action: 'save' },
  ): Promise<StepResult> {
    input.onSaving(record.name);
    const outcome = await deps.file.replace(record.handle, backupText(data), decision.expected);
    return outcome === 'changed' ? 'again' : advanceBase(deps, record, data);
  }

  async function load(record: LinkedFileRecord<H>, data: AppData, file: AppData): Promise<StepResult> {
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
    return advanceBase(deps, record, file);
  }

  async function attempt(record: LinkedFileRecord<H>): Promise<StepResult> {
    const { name } = record;
    const remote = await deps.file.read(record.handle);
    const { data, state } = deps.local.read();
    if (state !== 'stored') return pausedState(deps, name, state);
    const base = deps.marker.read() === record.id ? record.base : null;
    baseKnown = base !== null;
    const created = record.base === null && record.id === input.createdId;
    const decision = decideSync({ base, local: data, remote, created, pending: record.pending });
    switch (decision.action) {
      case 'settle':
        return decision.advance ? advanceBase(deps, record, data) : { kind: 'saved', name, savedAt: record.savedAt };
      case 'save':
        return save(record, data, decision);
      case 'load':
        return (await deps.holds.whileFree(() => load(record, data, decision.file))) ?? { kind: 'waiting', name };
      case 'ask': {
        if (decision.remember && !record.pending) await deps.records.writeLink({ ...record, pending: true });
        const { file, fileText, missing } = decision;
        return { kind: 'conflict', name, local: data, file, fileText, missing };
      }
      case 'problem':
        return { kind: 'problem', name, problem: decision.problem, text: decision.text };
    }
  }

  const link = await withLinkedFile(deps, async (record) => {
    for (let i = 0; i < ATTEMPTS; i += 1) {
      const result = await attempt(record);
      if (result !== 'again') return result;
    }
    return { kind: 'problem', name: record.name, problem: 'write', text: null };
  });
  return { link, loaded, baseKnown };
}
