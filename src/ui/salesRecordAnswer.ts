import { keepChoice, readKeptChoice } from './keptChoice';

/** Outside the app data, so it is not part of a backup. */
const KEY = 'invoo.salesRecords.v1';

/** `onSite`: customers pay in person and the explanation is not closed yet; `read`: it is. */
export type SalesRecordAnswer = 'remote' | 'onSite' | 'read';

const ANSWERS: readonly string[] = ['remote', 'onSite', 'read'] satisfies SalesRecordAnswer[];
const listeners = new Set<() => void>();

export function readSalesRecordAnswer(storage: Storage): SalesRecordAnswer | null {
  const stored = readKeptChoice(storage, KEY);
  return stored !== null && ANSWERS.includes(stored) ? (stored as SalesRecordAnswer) : null;
}

export function saveSalesRecordAnswer(storage: Storage, answer: SalesRecordAnswer): void {
  keepChoice(storage, KEY, answer);
  listeners.forEach((listener) => listener());
}

export function subscribeSalesRecordAnswer(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
