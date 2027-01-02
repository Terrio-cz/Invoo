import type { Invoice } from '../domain/invoice';
import { filledItems } from '../domain/invoiceTotals';
import { loadAppData, loadDraft, saveDraft } from './appDataStorage';
import { changeAppStore, openAppStore, storedState, syncAppStore } from './appStore';
import { isBlankDraft } from './blankDraft';
import type { InvoiceFingerprints } from './invoiceFingerprint';
import { originOf } from './invoiceMatch';
import { mergeAppData, type MergedAppData, type MergeReport } from './mergeAppData';
import { readOldData, readStoredTexts, type OldData } from './oldAddressData';
import { isBlank } from './syncDecision';
import { syncMarker } from './syncMarker';
import { readTransferMemory, writeTransferMemory } from './transferMemory';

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
  /** There was only an unsaved invoice, and it stayed where it was: DraftOutcome `kept` and `failed`. */
  | 'draftKept'
  | 'draftFailed'
  | 'notMergeable';

/**
 * `kept`: the target has an unsaved invoice of its own. `failed`: the browser refused to store the one that came. In both
 * cases it stays at the old address only. `finished`: it is among the saved ones here.
 */
export type DraftOutcome = 'none' | 'stored' | 'finished' | 'kept' | 'failed';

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

/** What the user filled in; the look, supplier and ids come from Invoo. */
function draftText({ number, customer, items, discount, note, ...rest }: Invoice): string {
  const { issueDate, dueDate, taxableSupplyDate, variableSymbol, paymentMethod } = rest;
  const rows = filledItems(items).map((item) => ({ ...item, id: '' }));
  const dates = [issueDate, dueDate, taxableSupplyDate];
  return JSON.stringify([number.trim(), customer, rows, discount, note, dates, variableSymbol, paymentMethod]);
}

function receiveDraft(storage: Storage, incoming: Invoice | null, invoices: readonly Invoice[]): DraftOutcome {
  if (incoming === null) return 'none';
  // Only what is certain: brought again by mistake it can be thrown away, left out by mistake it is missing.
  const [text, isOfItsOrigin] = [draftText(incoming), originOf(incoming)];
  if (invoices.some((invoice) => isOfItsOrigin(invoice) || draftText(invoice) === text)) return 'finished';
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
 * `persistent`: false when the browser blocks its storage, so nothing would outlive the visit. `fingerprints`: of the
 * invoices that came, made beforehand as that needs a pause. With them the invoices are known again the next time,
 * whatever is changed here meanwhile; without them that is guessed (invoiceMatch.ts).
 */
export function receiveTransfer(
  storage: Storage,
  persistent: boolean,
  incoming: OldData,
  fingerprints: InvoiceFingerprints | null = null,
): TransferOutcome {
  if (!persistent) return refused('storageBlocked');
  if (incoming.state !== 'ok') return refused(INCOMING_REFUSAL[incoming.state]);
  if (isBlank(incoming.data) && incoming.draft === null) return refused('incomingEmpty');
  // Looked at on a copy first: loading unreadable data writes, and the app is to tell the user about it.
  const { state } = readOldData(readStoredTexts(storage));
  if (state === 'newer') return refused('targetNewer');
  if (state === 'unreadable' || state === 'tooLarge') return refused('targetUnreadable');

  const loaded = loadAppData(storage);
  // The data that belonged to the linked file is gone, and the app would say so. Once there is data again it no longer
  // can, and would save it over the whole content of the file: without the marker it asks.
  if (loaded.nothingStored) syncMarker(storage).remove();
  const store = syncAppStore(storage, openAppStore(loaded));
  if (!store.canWrite) return refused(store.newer ? 'targetNewer' : 'targetUnreadable');
  // Read only now: another tab of this page may have written it during the pause.
  const memory = fingerprints === null ? new Map<string, string>() : readTransferMemory(storage);
  let merged: MergedAppData;
  try {
    merged = mergeAppData(store.data, incoming.data, (invoice) => memory.get(fingerprints?.get(invoice) ?? ''));
  } catch (error) {
    return { result: 'refused', reason: 'notMergeable', message: error instanceof Error ? error.message : '' };
  }
  const { data, report } = merged;
  const changed = data !== store.data;
  if (changed) {
    const { store: next } = changeAppStore(storage, store, { type: 'backup/restore', data });
    if (storedState(storage, next) !== 'stored') return refused('noRoom');
  }
  const draft = receiveDraft(storage, incoming.draft, data.invoices);
  if (isBlank(incoming.data) && draft === 'kept') return refused('draftKept');
  if (isBlank(incoming.data) && draft === 'failed') return refused('draftFailed');
  if (fingerprints !== null) {
    // After the invoices, so that it names none that is not stored. Refused by a full storage, it is only missing the
    // next time: the invoices stay.
    const came = [...fingerprints].map(([{ id }, print]) => [print, report.movedIds.get(id) ?? id] as const);
    writeTransferMemory(storage, memory, came, new Set(data.invoices.map(({ id }) => id)));
  }
  return {
    result: 'stored',
    report,
    draft,
    linked: changed && syncMarker(storage).read() !== null,
  };
}
