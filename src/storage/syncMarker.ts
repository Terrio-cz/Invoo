export const SYNC_MARKER_KEY = 'invoo.linkedFile.v1';

/**
 * The id of the base the data in the browser storage descends from. It lies next to that data on purpose: when the
 * data is lost or rolled back while IndexedDB keeps the base, the ids differ, and the base is not trusted.
 */
export interface SyncMarker {
  read(): string | null;
  write(id: string): void;
  /**
   * The id of the last write sent to the file since `write`; null when there is none. The data here holds at least
   * what that write sent: data rolled back to before it has lost this id too.
   */
  readSent(): string | null;
  writeSent(id: string): void;
  remove(): void;
}

// No id contains it.
const SENT = '+';

export function syncMarker(storage: Storage): SyncMarker {
  // A refused write only leaves the base untrusted, which ends in a question, so it needs no report.
  const quietly = <T>(action: () => T): T | null => {
    try {
      return action();
    } catch {
      return null;
    }
  };
  const parts = () => quietly(() => storage.getItem(SYNC_MARKER_KEY))?.split(SENT) ?? [];
  return {
    read: () => parts()[0] ?? null,
    write: (id) => void quietly(() => storage.setItem(SYNC_MARKER_KEY, id)),
    readSent: () => parts()[1] ?? null,
    writeSent: (id) => void quietly(() => storage.setItem(SYNC_MARKER_KEY, `${parts()[0] ?? ''}${SENT}${id}`)),
    remove: () => void quietly(() => storage.removeItem(SYNC_MARKER_KEY)),
  };
}
