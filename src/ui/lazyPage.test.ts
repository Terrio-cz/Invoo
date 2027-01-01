import { describe, expect, it } from 'vitest';
import { LazyPage } from './lazyPage';

describe('a page whose code is fetched when needed', () => {
  it('is fetched once, and is then there at once', async () => {
    let loads = 0;
    const page = new LazyPage(() => Promise.resolve(++loads));
    const first = page.fetch();
    expect(page.fetch()).toBe(first);
    await first;
    expect(page.getState()).toEqual({ module: 1, failed: false });
    expect(page.fetch()).toBeNull();
    expect(loads).toBe(1);
  });

  it('says that the fetch failed, and asks again the next time', async () => {
    let offline = true;
    const page = new LazyPage(() => (offline ? Promise.reject(new Error('offline')) : Promise.resolve('page')));
    await page.fetch();
    expect(page.getState()).toEqual({ module: null, failed: true });
    offline = false;
    await page.fetch();
    expect(page.getState()).toEqual({ module: 'page', failed: false });
  });
});
