import { customerKey } from '../domain/customerKey';
import type { Invoice } from '../domain/invoice';
import { loadAppData, loadDraft, saveDraft } from './appDataStorage';
import { changeAppStore, openAppStore, storedState, syncAppStore } from './appStore';
import { isBlankDraft } from './blankDraft';
import { mergeAppData, type MergedAppData, type MergeReport } from './mergeAppData';
import { readOldData, readStoredTexts, type OldData } from './oldAddressData';
import { isBlank } from './syncDecision';
import { syncMarker } from './syncMarker';

/** Why nothing was taken over. */
export type TransferRefusal =
  | 'storageBlocked'
  | 'incomingEmpty'
  | 'incomingUnreadable'
  | 'incomingNewer'
  | 'incomingTooLarge'
  | 'targetUnreadable'
  | 'targetNewer'
  | 'noRoom'
  | 'notMergeable';

/** `kept`: the target has an unsaved invoice of its own. `failed`: the browser refused to store the one that came. */
export type DraftOutcome = 'none' | 'stored' | 'kept' | 'failed';

export type TransferOutcome =
  | {
      result: 'stored';
      report: MergeReport;
      draft: DraftOutcome;
      /** The data changed here and belongs to a linked file or Google Drive, which the app brings up to date. */
      linked: boolean;
    }
  | {
      result: 'refused';
      reason: TransferRefusal;
      /** The Czech reason of `notMergeable`. */
      message?: string;
    };

const refused = (reason: TransferRefusal): TransferOutcome => ({ result: 'refused', reason });

const INCOMING_REFUSAL = {
  empty: 'incomingEmpty',
  unreadable: 'incomingUnreadable',
  newer: 'incomingNewer',
  tooLarge: 'incomingTooLarge',
} as const;

function receiveDraft(storage: Storage, incoming: Invoice | null, invoices: readonly Invoice[]): DraftOutcome {
  if (incoming === null) return 'none';
  const finished = invoices.some(
    (invoice) =>
      invoice.number.trim() === incoming.number.trim() &&
      invoice.issueDate === incoming.issueDate &&
      customerKey(invoice.customer) === customerKey(incoming.customer),
  );
  if (finished) return 'none';
  // The logo id means another logo here; the editor takes the one of the profile anyway.
  const draft = { ...incoming, appearance: { ...incoming.appearance, logoId: null } };
  const present = loadDraft(storage);
  if (present !== null && !isBlankDraft(present)) {
    return JSON.stringify(present) === JSON.stringify(draft) ? 'stored' : 'kept';
  }
  return saveDraft(storage, draft) ? 'stored' : 'failed';
}

/**
 * Adds what came from the old address to what this browser storage holds. It runs without a pause, so no other tab
 * writes in between, and it stores everything or nothing; only the unsaved invoice can be refused apart.
 *
 * `persistent`: false when the browser blocks its storage, so nothing would outlive the visit.
 */
export function receiveTransfer(storage: Storage, persistent: boolean, incoming: OldData): TransferOutcome {
  if (!persistent) return refused('storageBlocked');
  if (incoming.state !== 'ok') return refused(INCOMING_REFUSAL[incoming.state]);
  if (isBlank(incoming.data) && incoming.draft === null) return refused('incomingEmpty');
  // Looked at on a copy first: loading unreadable data writes, and the app is to tell the user about it.
  const { state } = readOldData(readStoredTexts(storage));
  if (state === 'newer') return refused('targetNewer');
  if (state === 'unreadable' || state === 'tooLarge') return refused('targetUnreadable');

  const store = syncAppStore(storage, openAppStore(loadAppData(storage)));
  if (!store.canWrite) return refused(store.newer ? 'targetNewer' : 'targetUnreadable');
  let merged: MergedAppData;
  try {
    merged = mergeAppData(store.data, incoming.data);
  } catch (error) {
    return { result: 'refused', reason: 'notMergeable', message: error instanceof Error ? error.message : '' };
  }
  const { data, report } = merged;
  const changed = data !== store.data;
  if (changed) {
    const { store: next } = changeAppStore(storage, store, { type: 'backup/restore', data });
    if (storedState(storage, next) !== 'stored') return refused('noRoom');
  }
  return {
    result: 'stored',
    report,
    draft: receiveDraft(storage, incoming.draft, data.invoices),
    linked: changed && syncMarker(storage).read() !== null,
  };
}
