/**
 * Forms opened on the current data hold back an automatic load, in every tab of this browser: a load made by another
 * tab reaches this one too, and saving the form would then put its old copy over the newer data.
 */
export interface LoadHolds {
  /** Holds loads back until the returned function is called; its promise ends once they are free to run. */
  hold(): () => Promise<void>;
  /** Runs the load while no tab holds it back; null when one does. */
  whileFree<T>(load: () => Promise<T>): Promise<T | null>;
}

const LOCK = 'invoo.linkedFile.loadHold';

/** Forms share the lock, a load takes it alone. The browser frees the lock of a closed tab. */
export function webLockHolds(locks: LockManager): LoadHolds {
  return {
    hold() {
      const waiting = new AbortController();
      let release = () => waiting.abort();
      const released = locks
        .request(LOCK, { mode: 'shared', signal: waiting.signal }, () => {
          if (waiting.signal.aborted) return;
          return new Promise<void>((resolve) => {
            release = resolve;
          });
        })
        .then(
          () => undefined,
          () => undefined,
        );
      return () => {
        release();
        return released;
      };
    },
    async whileFree(load) {
      return locks.request(LOCK, { ifAvailable: true }, async (lock) => (lock === null ? null : load()));
    },
  };
}
