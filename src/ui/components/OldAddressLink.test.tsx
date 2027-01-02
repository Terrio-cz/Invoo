import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyAppData, type AppData } from '../../storage/appData';
import { DATA_KEY } from '../../storage/appDataStorage';
import { MemoryStorage } from '../../storage/memoryStorage';
import { fixtureInvoice, fixtureProfile } from '../../test/invoiceFixture';
import { InvoiceList } from '../pages/InvoiceList';
import { Landing } from '../pages/Landing';
import { DataSection } from '../pages/settings/DataSection';
import type { SettingsState } from '../pages/settings/useSettings';
import { StoreProvider } from '../StoreProvider';

vi.mock('../linkedFileContext', () => ({
  useLinkedFile: () => ({ drive: null, link: { kind: 'off' }, place: 'file' }),
  useLoadHold: () => undefined,
}));
// What stands beside the line and has tests of its own.
vi.mock('./DriveCard', () => ({ DriveCard: () => null }));
vi.mock('./DriveOffer', () => ({ DriveOffer: () => null }));
vi.mock('./DriveReturning', () => ({ DriveReturning: () => null }));
vi.mock('./LinkedFileOption', () => ({ LinkedFileOption: () => null }));

const LINE = 'Měl jsi Invoo na staré adrese? <a href="./prenos.html">Přenes si faktury sem.</a>';

const local = new MemoryStorage();
const tab = new MemoryStorage();

beforeEach(() => {
  local.clear();
  tab.clear();
  vi.stubGlobal('window', { localStorage: local, sessionStorage: tab, location: { hash: '' } });
  vi.stubGlobal('sessionStorage', tab);
});

function show(page: React.ReactNode, data: Partial<AppData> = {}): string {
  local.setItem(DATA_KEY, JSON.stringify({ ...emptyAppData(), ...data }));
  return renderToStaticMarkup(<StoreProvider>{page}</StoreProvider>);
}

const WITH_INVOICE = { invoices: [fixtureInvoice()] };
const WITH_SUPPLIER = { supplier: fixtureProfile() };

describe('the way to the invoices left at the old address', () => {
  it('is on the landing page only while nothing of theirs is here', () => {
    expect(show(<Landing />)).toContain(LINE);
    expect(show(<Landing />, WITH_INVOICE)).not.toContain(LINE);
    expect(show(<Landing />, WITH_SUPPLIER)).not.toContain(LINE);
  });

  it('is in the list of invoices only while there is none', () => {
    expect(show(<InvoiceList />)).toContain(LINE);
    expect(show(<InvoiceList />, WITH_SUPPLIER)).toContain(LINE);
    expect(show(<InvoiceList />, WITH_INVOICE)).not.toContain(LINE);
  });

  it('is always in the data section of the settings', () => {
    for (const data of [emptyAppData(), { ...emptyAppData(), ...WITH_INVOICE, ...WITH_SUPPLIER }]) {
      const settings = { data, storing: true, canWrite: true, pending: null } as unknown as SettingsState;
      expect(show(<DataSection settings={settings} />, data)).toContain(LINE);
    }
  });
});
