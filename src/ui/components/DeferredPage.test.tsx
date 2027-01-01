import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DATA_KEY } from '../../storage/appDataStorage';
import { MemoryStorage } from '../../storage/memoryStorage';
import { LazyPage } from '../lazyPage';

/** What a page whose code cannot be had says over this browser storage. */
async function failedPage(localStorage: Storage): Promise<string> {
  vi.stubGlobal('window', { localStorage });
  // The app opens its storage once; each case is an opening of its own.
  vi.resetModules();
  const { StoreProvider } = await import('../StoreProvider');
  const { DeferredPage } = await import('./DeferredPage');
  const page = new LazyPage<null>(() => Promise.reject(new Error('offline')));
  await page.fetch();
  return renderToStaticMarkup(
    <StoreProvider>
      <DeferredPage page={page} title="Faktura">
        {() => null}
      </DeferredPage>
    </StoreProvider>,
  );
}

const refusing = (): Storage => {
  const storage = new MemoryStorage();
  storage.getItem = () => {
    throw new Error('blocked');
  };
  return storage;
};

const newer = (): Storage => {
  const storage = new MemoryStorage();
  storage.setItem(DATA_KEY, JSON.stringify({ version: 99 }));
  return storage;
};

describe('DeferredPage that failed', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('offers to load the app anew when the data is stored', async () => {
    const html = await failedPage(new MemoryStorage());
    expect(html).toContain('o nic nepřijdeš');
    expect(html).toContain('>Načíst znovu</button>');
  });

  it.each([
    ['the browser storage refuses', refusing],
    ['the stored data comes from a newer Invoo', newer],
  ])('offers only to fetch the page again when %s', async (_case, storage) => {
    const html = await failedPage(storage());
    expect(html).not.toContain('o nic nepřijdeš');
    expect(html).not.toContain('>Načíst znovu</button>');
    expect(html).toContain('>Zkusit znovu</button>');
  });
});
