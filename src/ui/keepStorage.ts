/** Outside the app data, so it is not part of a backup: the request is made once per browser. */
const KEY = 'invoo.keepStorage.v1';

/** `storage` is missing in an insecure context and in old browsers, whatever the DOM types say. */
export interface KeepingBrowser {
  readonly userAgent: string;
  readonly storage?: Partial<Pick<StorageManager, 'persist' | 'persisted'>>;
  readonly permissions?: { query(permission: { name: 'persistent-storage' }): Promise<{ state: PermissionState }> };
}

const LONGEST_WAIT_MS = 2000;

let underWay: Promise<boolean> | null = null;

export function canAskToKeep(browser: KeepingBrowser = navigator): boolean {
  return typeof browser.storage?.persist === 'function' && typeof browser.storage.persisted === 'function';
}

export function asksTheUser(browser: KeepingBrowser = navigator): boolean {
  // Only Firefox puts its own question to the user; on iOS it is WebKit ("FxiOS"), which answers silently.
  return browser.userAgent.includes('Firefox/');
}

/** False also when the browser has no such method, throws or rejects. */
async function agreement(question: () => Promise<boolean> | undefined): Promise<boolean> {
  try {
    return (await question()) === true;
  } catch {
    return false;
  }
}

export function askToKeep(browser: KeepingBrowser = navigator): Promise<boolean> {
  return agreement(() => browser.storage?.persist?.());
}

/** Asks a browser that answers on its own, at most once; the caller neither waits nor learns the answer. */
export function askOnceToKeep(storage: Storage, browser: KeepingBrowser = navigator): void {
  if (!canAskToKeep(browser) || asksTheUser(browser)) return;
  try {
    if (storage.getItem(KEY) !== null) return;
    // Written before asking: a browser that cannot remember the question is not asked again and again.
    storage.setItem(KEY, '1');
  } catch {
    return;
  }
  underWay = askToKeep(browser);
}

/** The browser's current answer; a request this page has under way gets a moment to be answered first. */
export async function isKept(browser: KeepingBrowser = navigator): Promise<boolean> {
  if (underWay !== null) {
    await Promise.race([underWay, new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT_MS))]);
  }
  return agreement(() => browser.storage?.persisted?.());
}
