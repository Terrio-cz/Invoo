import { backupText } from './backupFile';
import type { ReplacedCopy } from './linkedFileRecords';
import type { LinkState } from './linkedFileState';
import { canonicalText, isBlank, withLaterBackupDate, type RemoteContent } from './syncDecision';
import { advanceBase, withLinkedFile, type SyncDeps } from './syncSteps';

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
  /** The state says why. */
  | { result: 'failed' };

type Download = (text: string, source: VersionSource) => void;

/** The text of a version worth keeping; null when it holds nothing. */
function losingText(remote: RemoteContent & { text: string }): string | null {
  if (remote.kind === 'empty' || (remote.kind === 'data' && isBlank(remote.data))) return null;
  return remote.text;
}

/**
 * Replaces one version by the other after the user's choice; the caller holds the lock. The losing version is stored
 * and downloaded first, and both sides must still be what the user was shown.
 */
export async function applyChoice<H>(
  deps: SyncDeps<H>,
  shown: OpenQuestion,
  choice: VersionSource,
  download: Download,
): Promise<{ link: LinkState; outcome: ChoiceOutcome }> {
  let outcome: ChoiceOutcome = { result: 'failed' };
  const stop = (result: 'changed' | 'notKept'): LinkState => {
    outcome = { result };
    return shown;
  };
  const shownText = shown.kind === 'conflict' ? shown.fileText : shown.text;

  const link = await withLinkedFile(deps, async (record) => {
    const remote = await deps.file.read(record.handle);
    const local = deps.local.read();
    if (!local.stored) return { kind: 'paused', name: record.name };
    if (!('text' in remote) || remote.text !== shownText) return stop('changed');
    if (shown.kind === 'conflict' && canonicalText(local.data) !== canonicalText(shown.local)) return stop('changed');
    if (choice === 'file' && remote.kind !== 'data') return stop('changed');

    const losing = choice === 'browser' ? losingText(remote) : isBlank(local.data) ? null : backupText(local.data);
    if (losing !== null) {
      const source = choice === 'browser' ? 'file' : 'browser';
      try {
        await deps.records.writeReplaced({ text: losing, source, at: deps.now() });
      } catch {
        return stop('notKept');
      }
      download(losing, source);
    }

    const now = deps.local.read();
    if (!now.stored) return { kind: 'paused', name: record.name };
    if (now.data !== local.data) return stop('changed');
    if (choice === 'file' && remote.kind === 'data') {
      if (!deps.local.restore(withLaterBackupDate(remote.data, local.data))) {
        return { kind: 'paused', name: record.name };
      }
    } else if ((await deps.file.replace(record.handle, backupText(local.data), remote.text)) === 'changed') {
      return stop('changed');
    }
    outcome = { result: 'applied', kept: losing !== null };
    return advanceBase(deps, record, choice === 'file' && remote.kind === 'data' ? remote.data : local.data);
  });
  return { link, outcome };
}
