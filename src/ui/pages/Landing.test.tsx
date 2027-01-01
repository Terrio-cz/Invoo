import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryStorage } from '../../storage/memoryStorage';
import { StoreProvider } from '../StoreProvider';
import { writeUnsent } from '../unsentSentence';
import { Landing } from './Landing';

const held = vi.hoisted(() => vi.fn());
vi.mock('../linkedFileContext', () => ({
  useLinkedFile: () => ({ drive: null, link: { kind: 'off' } }),
  useLoadHold: held,
}));

const local = new MemoryStorage();
const tab = new MemoryStorage();

beforeEach(() => {
  local.clear();
  tab.clear();
  held.mockClear();
  vi.stubGlobal('window', { localStorage: local, sessionStorage: tab, location: { hash: '' } });
  vi.stubGlobal('sessionStorage', tab);
});

const show = () =>
  renderToStaticMarkup(
    <StoreProvider>
      <Landing />
    </StoreProvider>,
  );

describe('Landing', () => {
  it('holds the page for a sentence not yet sent, and for nothing when there is none', () => {
    show();
    expect(held).toHaveBeenLastCalledWith(false);
    writeUnsent({ customer: '', description: 'káva', unitPriceCents: 0 });
    show();
    expect(held).toHaveBeenLastCalledWith(true);
  });
});
