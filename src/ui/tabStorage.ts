import { readStoredRecord, removeStored, writeStoredRecord } from '../storage/storedJson';
import type { JsonRecord } from '../storage/untrustedJson';

// What a tab keeps for itself over a reload. A browser that refuses it leaves the page with its memory only.

/** sessionStorage; null where the browser refuses it. */
export function tabStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function readTab(key: string): JsonRecord | null {
  const storage = tabStorage();
  return storage && readStoredRecord(storage, key);
}

export function writeTab(key: string, value: object | null): void {
  const storage = tabStorage();
  if (!storage) return;
  if (value === null) removeStored(storage, key);
  else writeStoredRecord(storage, key, value);
}
