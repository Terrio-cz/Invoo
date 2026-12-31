import { backupText } from './backupFile';
import type { LinkedFileRecord, ReplacedCopy } from './linkedFileRecords';
import type { LinkState } from './linkedFileState';
import { canonicalText, isBlank, withLaterBackupDate, type RemoteContent } from './syncDecision';
import { advanceBase, knownBase, pausedState, withLinkedFile, writeFile, type SyncDeps } from './syncSteps';
import { readVector, versionOf } from './syncVector';

export type VersionSource = ReplacedCopy['source'];

/** The states that offer a choice: two versions, or a file without readable data. */
export type OpenQuestion = LinkState & ({ kind: 'conflict' } | { kind: 'problem'; text: string });

export function openQuestion(link: LinkState): OpenQuestion | null {
  if (link.kind === 'conflict') return link;
  return link.kind === 'problem' && link.text !== null ? { ...link, text: link.text } : null;
}

export type ChoiceOutcome =
  /** `kept`: the other version was stored and downloaded; false when there was nothing in it. */
  | { result: 'applied'; kept: boolean }
  /** File or browser hold something else than what the user was shown: nothing was replaced. */
  | { result: 'changed' }
  /** The other version could not be stored, so nothing was replaced. */
  | { result: 'notKept' }
  /** A form is open on the data the file would replace, here or in another tab: nothing was replaced. */
  | { result: 'held' }
  /** The state says why. */
  | { result: 'failed' };

export interface Choice {
  shown: OpenQuestion;
  choice: VersionSource;
  /** Whether a form opened on the current data holds loads back in this tab. */
  held: () => boolean;
  download: (text: string, source: VersionSource) => void;
}

/** The text of a version worth keeping; null when it holds nothing. */
function losingText(remote: RemoteContent & { text: string }): string | null {
  if (remote.kind === 'empty' || (remote.kind === 'data' && isBlank(remote.data))) return null;
  return remote.text;
}

/**
 * Replaces one version by the other after the user's choice; the caller holds the lock. The losing version is stored
 * and downloaded first, and both sides must still be what the user was shown. Data under an open form is never
 * replaced: saving the form would put its old copy over the chosen version.
 */
export async function applyChoice<H>(
  deps: SyncDeps<H>,
  { shown, choice, held, download }: Choice,
): Promise<{ link: LinkState; outcome: ChoiceOutcome }> {
  let outcome: ChoiceOutcome = { result: 'failed' };
  const stop = (result: 'changed' | 'notKept' | 'held'): LinkState => {
    outcome = { result };
    return shown;
  };
  const shownText = shown.kind === 'conflict' ? shown.fileText : shown.text;

  async function apply(record: LinkedFileRecord<H>): Promise<LinkState> {
    if (choice === 'file' && held()) return stop('held');
    const remote = await deps.file.read(record.handle);
    const local = deps.local.read();
    if (local.state !== 'stored') return pausedState(deps, record.name, local.state);
    // The file is out of reach, which is no change of what the user was shown: its own state says what is wrong.
    if (!('text' in remote)) return { kind: 'problem', name: record.name, problem: remote.kind, text: null };
    if (remote.text !== shownText) return stop('changed');
    if (shown.kind === 'conflict' && canonicalText(local.data) !== canonicalText(shown.local)) return stop('changed');
    if (choice === 'file' && remote.kind !== 'data') return stop('changed');

    const losing = choice === 'browser' ? losingText(remote) : isBlank(local.data) ? null : backupText(local.data);
    const source = choice === 'browser' ? 'file' : 'browser';
    if (losing !== null) {
      try {
        await deps.records.writeReplaced({ text: losing, source, at: deps.now() });
      } catch {
        return stop('notKept');
      }
    }

    // From here to the restore nothing waits, so what is checked is what gets replaced.
    const now = deps.local.read();
    if (now.state !== 'stored') return pausedState(deps, record.name, now.state);
    if (now.data !== local.data) return stop('changed');
    if (choice === 'file' && held()) return stop('held');
    if (losing !== null) download(losing, source);
    const known = knownBase(deps, record);
    const applied = (): ChoiceOutcome => ({ result: 'applied', kept: losing !== null });
    const taken = choice === 'file' && remote.kind === 'data' ? remote.data : null;
    if (taken) {
      if (!deps.local.restore(withLaterBackupDate(taken, local.data))) {
        return pausedState(deps, record.name, 'unsaved');
      }
      // Loaded: the choice holds, whatever the write below ends in.
      outcome = applied();
    }
    // The chosen version goes into the file as the one after both, also when it is the file's own: a computer whose
    // version was given up here then takes it without a question.
    const chosen = taken ?? local.data;
    const version = await writeFile(deps, record, known, chosen, remote.text);
    if (version !== 'changed') {
      outcome = applied();
      return advanceBase(deps, record, chosen, version);
    }
    if (!taken) return stop('changed');
    // The file moved on meanwhile. The data here are the version of the file that was chosen; the next look decides.
    const seen = versionOf(readVector(remote.text), canonicalText(taken));
    return advanceBase(deps, record, taken, { ...known, seen });
  }

  const link = await withLinkedFile(deps, async (record) =>
    choice === 'browser' ? apply(record) : ((await deps.holds.whileFree(() => apply(record))) ?? stop('held')),
  );
  return { link, outcome };
}
