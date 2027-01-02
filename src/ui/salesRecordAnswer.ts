/** Outside the app data, so it is not part of a backup. */
const KEY = 'invoo.salesRecords.v1';

/** `onSite`: customers pay in person and the explanation is not closed yet; `read`: it is. */
export type SalesRecordAnswer = 'remote' | 'onSite' | 'read';

const ANSWERS: readonly string[] = ['remote', 'onSite', 'read'] satisfies SalesRecordAnswer[];

export function readSalesRecordAnswer(storage: Storage): SalesRecordAnswer | null {
  const stored = storage.getItem(KEY);
  return stored !== null && ANSWERS.includes(stored) ? (stored as SalesRecordAnswer) : null;
}

export function saveSalesRecordAnswer(storage: Storage, answer: SalesRecordAnswer): void {
  try {
    storage.setItem(KEY, answer);
  } catch {
    // A full storage must not break the button: the answer then lasts for the visit, in component state.
  }
}
