import { isRecord, type JsonRecord } from './untrustedJson';

/** The object under the key; null when there is none, or something else. */
export function readStoredRecord(storage: Storage, key: string): JsonRecord | null {
  try {
    const value: unknown = JSON.parse(storage.getItem(key) ?? 'null');
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}

/** False when the browser refused to store it. */
export function writeStoredRecord(storage: Storage, key: string, value: object): boolean {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeStored(storage: Storage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // A browser that refuses its storage holds nothing there either.
  }
}
