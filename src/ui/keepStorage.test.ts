import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryStorage } from '../storage/memoryStorage';
import { QuotaStorage } from '../test/quotaStorage';
import type { KeepingBrowser } from './keepStorage';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; rv:143.0) Gecko/20100101 Firefox/143.0';
const FIREFOX_IOS = 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/143.0 Mobile Safari/605.1';

function fakeBrowser({ userAgent = CHROME, persist = () => Promise.resolve(true), kept = false } = {}) {
  const storage = { persist: vi.fn(persist), persisted: vi.fn(() => Promise.resolve(kept)) };
  return { userAgent, storage };
}

/** A new module, as after a reload: no request of an earlier page is under way. */
async function load() {
  vi.resetModules();
  return import('./keepStorage');
}

let keep: Awaited<ReturnType<typeof load>>;
beforeEach(async () => {
  keep = await load();
});

describe('askOnceToKeep', () => {
  it('asks a silent browser once, also after a reload', async () => {
    const browser = fakeBrowser();
    const storage = new MemoryStorage();
    keep.askOnceToKeep(storage, browser);
    keep.askOnceToKeep(storage, browser);
    (await load()).askOnceToKeep(storage, browser);
    expect(browser.storage.persist).toHaveBeenCalledTimes(1);
  });

  it('asks Firefox for iOS, which is silent, but never Firefox, which asks the user', () => {
    const ios = fakeBrowser({ userAgent: FIREFOX_IOS });
    const firefox = fakeBrowser({ userAgent: FIREFOX });
    keep.askOnceToKeep(new MemoryStorage(), ios);
    keep.askOnceToKeep(new MemoryStorage(), firefox);
    expect(ios.storage.persist).toHaveBeenCalledTimes(1);
    expect(firefox.storage.persist).not.toHaveBeenCalled();
  });

  it('does not ask when it cannot remember having asked', () => {
    const browser = fakeBrowser();
    keep.askOnceToKeep(new QuotaStorage(0), browser);
    expect(browser.storage.persist).not.toHaveBeenCalled();
  });

  it('changes nothing in a browser without the interface', async () => {
    const storage = new MemoryStorage();
    const old: KeepingBrowser = { userAgent: CHROME };
    keep.askOnceToKeep(storage, old);
    expect(storage.length).toBe(0);
    await expect(keep.isKept(old)).resolves.toBe(false);
    await expect(keep.askToKeep(old)).resolves.toBe(false);
  });

  it.each([
    [
      'throws',
      (): Promise<boolean> => {
        throw new Error('blocked');
      },
    ],
    ['rejects', () => Promise.reject<boolean>(new Error('blocked'))],
  ])('stays quiet when persist %s', async (_, persist) => {
    const browser = fakeBrowser({ persist });
    expect(() => keep.askOnceToKeep(new MemoryStorage(), browser)).not.toThrow();
    await expect(keep.isKept(browser)).resolves.toBe(false);
    await expect(keep.askToKeep(browser)).resolves.toBe(false);
  });
});

describe('isKept', () => {
  it('waits for the request under way before it reads the answer', async () => {
    let agree = (): void => undefined;
    let kept = false;
    const persist = () =>
      new Promise<boolean>((resolve) => {
        agree = () => {
          kept = true;
          resolve(true);
        };
      });
    const browser: KeepingBrowser = { userAgent: CHROME, storage: { persist, persisted: () => Promise.resolve(kept) } };
    keep.askOnceToKeep(new MemoryStorage(), browser);
    const answer = keep.isKept(browser);
    agree();
    await expect(answer).resolves.toBe(true);
  });

  it('reads the answer after 2 s when the request is never answered', async () => {
    vi.useFakeTimers();
    const browser = fakeBrowser({ persist: () => new Promise<boolean>(() => undefined), kept: true });
    keep.askOnceToKeep(new MemoryStorage(), browser);
    const answer = keep.isKept(browser);
    await vi.advanceTimersByTimeAsync(1999);
    expect(browser.storage.persisted).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(answer).resolves.toBe(true);
    vi.useRealTimers();
  });

  it('says what the browser says now, not that it was once asked', async () => {
    const storage = new MemoryStorage();
    const browser = fakeBrowser({ kept: false });
    keep.askOnceToKeep(storage, browser);
    await expect(keep.isKept(browser)).resolves.toBe(false);
  });

  it('is false when persisted rejects', async () => {
    const browser: KeepingBrowser = {
      userAgent: CHROME,
      storage: { persisted: () => Promise.reject(new Error('blocked')) },
    };
    await expect(keep.isKept(browser)).resolves.toBe(false);
  });
});

describe('isKeepDenied', () => {
  const answering = (state: PermissionState) => () => Promise.resolve({ state });

  it.each([
    ['Firefox that was refused for good', FIREFOX, answering('denied'), true],
    ['Firefox that may still ask', FIREFOX, answering('prompt'), false],
    ['Firefox without the query', FIREFOX, () => Promise.reject<{ state: PermissionState }>(new TypeError()), false],
    ['a silent browser, which can agree later', CHROME, answering('denied'), false],
  ])('%s', async (_, userAgent, query, denied) => {
    const { isKeepDenied } = await import('./keepRefusal');
    await expect(isKeepDenied({ userAgent, permissions: { query } })).resolves.toBe(denied);
  });

  it('is false in a browser without permissions', async () => {
    const { isKeepDenied } = await import('./keepRefusal');
    await expect(isKeepDenied({ userAgent: FIREFOX })).resolves.toBe(false);
  });
});
