interface StoreState {
  persistent: boolean;
  canWrite: boolean;
  lastWriteFailed: boolean;
  legacyBlocking: boolean;
}

/** Whether the browser storage takes this page's changes: what is not stored is gone with the page. */
export function isStoring({ persistent, canWrite, lastWriteFailed, legacyBlocking }: StoreState): boolean {
  return persistent && canWrite && !lastWriteFailed && !legacyBlocking;
}
