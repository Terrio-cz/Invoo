export const SYNC_MARKER_KEY = 'invoo.linkedFile.v1';

/**
 * The id of the base the data in the browser storage descends from. It lies next to that data on purpose: when the
 * data is lost or rolled back while IndexedDB keeps the base, the ids differ, and the base is not trusted.
 */
export interface SyncMarker {
  read(): string | null;
  write(id: string): void;
  remove(): void;
}

export function syncMarker(storage: Storage): SyncMarker {
  // A refused write only leaves the base untrusted, which ends in a question, so it needs no report.
  const quietly = <T>(action: () => T): T | null => {
    try {
      return action();
    } catch {
      return null;
    }
  };
  return {
    read: () => quietly(() => storage.getItem(SYNC_MARKER_KEY)),
    write: (id) => void quietly(() => storage.setItem(SYNC_MARKER_KEY, id)),
    remove: () => void quietly(() => storage.removeItem(SYNC_MARKER_KEY)),
  };
}
