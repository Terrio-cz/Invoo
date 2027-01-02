import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyParty, type Invoice } from '../domain/invoice';
import { fixtureInvoice, fixtureItem, fixtureProfile } from '../test/invoiceFixture';
import { olderAppData } from '../test/olderAppData';
import { storageSnapshot } from '../test/storageSnapshot';
import { emptyAppData, type AppData } from './appData';
import { DATA_KEY, DRAFT_KEY, loadAppData, loadDraft, PREVIOUS_DATA_KEY } from './appDataStorage';
import { MemoryStorage } from './memoryStorage';
import type { OldData } from './oldAddressData';
import { receiveTransfer } from './receiveTransfer';
import { SYNC_MARKER_KEY } from './syncMarker';

const book = (...numbers: string[]): AppData => ({
  ...emptyAppData(),
  supplier: fixtureProfile(),
  invoices: numbers.map((number) => fixtureInvoice({ id: number, number, variableSymbol: number })),
});
const came = (data: AppData, draft: Invoice | null = null): OldData => ({ state: 'ok', data, draft });
const text = (data: object) => JSON.stringify(data);
const draftOf = (number: string, overrides: Partial<Invoice> = {}) => fixtureInvoice({ number, ...overrides });
const BLANK_DRAFT = fixtureInvoice({ customer: emptyParty(), items: [fixtureItem('', '1', 0)] });

function storageWith(entries: Record<string, string>): MemoryStorage {
  const storage = new MemoryStorage();
  for (const [key, value] of Object.entries(entries)) storage.setItem(key, value);
  return storage;
}

const storedNumbers = (storage: Storage) => loadAppData(storage).data.invoices.map(({ number }) => number);

afterEach(() => vi.restoreAllMocks());

describe('receiveTransfer', () => {
  it('stores what came next to what was here', () => {
    const storage = storageWith({ [DATA_KEY]: text(book('001')) });
    expect(receiveTransfer(storage, true, came(book('002')))).toMatchObject({ result: 'stored', linked: false });
    expect(storedNumbers(storage)).toEqual(['002', '001']);
  });

  it('adds to data still stored the way it was before version 3', () => {
    const storage = storageWith({ [PREVIOUS_DATA_KEY]: olderAppData(book('001')) });
    receiveTransfer(storage, true, came(book('002')));
    expect(storedNumbers(storage)).toEqual(['002', '001']);
  });

  it('writes nothing when everything was here already', () => {
    const entries = { [DATA_KEY]: text(book('001')) };
    const storage = storageWith(entries);
    receiveTransfer(storage, true, came(book('001')));
    expect(storageSnapshot(storage)).toEqual(entries);
  });

  it('says that a linked file gets the added invoices, and only when there are some', () => {
    const storage = storageWith({ [DATA_KEY]: text(book('001')), [SYNC_MARKER_KEY]: 'base-1' });
    expect(receiveTransfer(storage, true, came(book('001')))).toMatchObject({ linked: false });
    expect(receiveTransfer(storage, true, came(book('002')))).toMatchObject({ linked: true });
  });

  it('forgets what the linked file had in common with data that is gone here', () => {
    // Otherwise the app would take the transferred invoices for a change of that data and save them over the file.
    const storage = storageWith({ [SYNC_MARKER_KEY]: 'base-1' });
    expect(receiveTransfer(storage, true, came(book('002')))).toMatchObject({ result: 'stored', linked: false });
    expect(storage.getItem(SYNC_MARKER_KEY)).toBeNull();
  });

  it.each<[string, Record<string, string>, OldData, string]>([
    ['unreadable data here', { [DATA_KEY]: '{"version":' }, came(book('002')), 'targetUnreadable'],
    ['newer data here', { [DATA_KEY]: text({ ...book('001'), version: 99 }) }, came(book('002')), 'targetNewer'],
    ['a backup of an empty Invoo', { [DATA_KEY]: text(book('001')) }, came(emptyAppData()), 'incomingEmpty'],
    [
      'unreadable data that came',
      { [DATA_KEY]: text(book('001')) },
      { ...came(emptyAppData()), state: 'unreadable' },
      'incomingUnreadable',
    ],
    [
      'newer data that came',
      { [DATA_KEY]: text(book('001')) },
      { ...came(emptyAppData()), state: 'newer' },
      'incomingNewer',
    ],
    [
      'too much data that came',
      { [DATA_KEY]: text(book('001')) },
      { ...came(emptyAppData()), state: 'tooLarge' },
      'incomingTooLarge',
    ],
  ])('refuses %s and leaves the storage as it was', (_, entries, incoming, reason) => {
    const storage = storageWith(entries);
    expect(receiveTransfer(storage, true, incoming)).toEqual({ result: 'refused', reason });
    expect(storageSnapshot(storage)).toEqual(entries);
  });

  it('refuses what would be over 10 000 invoices and leaves the storage as it was', () => {
    const entries = { [DATA_KEY]: text(book(...Array.from({ length: 10_000 }, (_, i) => String(i + 1)))) };
    const storage = storageWith(entries);
    expect(receiveTransfer(storage, true, came(book('99999')))).toMatchObject({
      result: 'refused',
      message: expect.stringContaining('nejvýš 10 000') as string,
    });
    expect(storageSnapshot(storage)).toEqual(entries);
  });

  it('does not report success when the browser blocks its storage', () => {
    expect(receiveTransfer(new MemoryStorage(), false, came(book('001')))).toEqual({
      result: 'refused',
      reason: 'storageBlocked',
    });
  });

  it('changes nothing when the invoices do not fit', () => {
    const entries = { [DATA_KEY]: text(book('001')) };
    const storage = storageWith(entries);
    storage.failingKeys.add(DATA_KEY);
    expect(receiveTransfer(storage, true, came(book('002'), draftOf('003')))).toEqual({
      result: 'refused',
      reason: 'noRoom',
    });
    expect(storageSnapshot(storage)).toEqual(entries);
  });

  describe('with an unsaved invoice', () => {
    const filled = draftOf('002', { note: 'zdejší' });
    const incoming = draftOf('002', { note: 'přenesená' });

    it.each<[string, Record<string, string>, string, string]>([
      ['takes it when there is none here', {}, 'stored', 'přenesená'],
      ['takes it over one nobody filled in', { [DRAFT_KEY]: text(BLANK_DRAFT) }, 'stored', 'přenesená'],
      ['keeps the one written here', { [DRAFT_KEY]: text(filled) }, 'kept', 'zdejší'],
      ['knows the one it brought before', { [DRAFT_KEY]: text(incoming) }, 'stored', 'přenesená'],
    ])('%s', (_, entries, draft, note) => {
      const storage = storageWith({ [DATA_KEY]: text(book('001')), ...entries });
      expect(receiveTransfer(storage, true, came(book('001'), incoming))).toMatchObject({ result: 'stored', draft });
      expect(loadDraft(storage)?.note).toBe(note);
    });

    const row = (id: string) => [fixtureItem('Vývoj', '10', 80_000, 0, id)];

    it.each<[string, Partial<Invoice>, Partial<Invoice>]>([
      ['as it was', {}, {}],
      [
        'after it got another number and note',
        { items: row('0a1b2c3d') },
        { items: row('0a1b2c3d'), number: '9', note: 'x' },
      ],
    ])('does not bring back one that was finished here %s', (_, draft, finished) => {
      const saved = { ...draftOf('002', { variableSymbol: '2' }), ...finished };
      const storage = storageWith({ [DATA_KEY]: text({ ...book(), invoices: [saved] }) });
      const unsaved = draftOf('002', { variableSymbol: '2', ...draft });
      expect(receiveTransfer(storage, true, came(book('001'), unsaved))).toMatchObject({ draft: 'finished' });
      expect(loadDraft(storage)).toBeNull();
    });

    it.each<[string, Partial<Invoice>]>([
      [
        'says something else under the same number, day and customer',
        { items: [fixtureItem('Kurz', '1', 10_000, 0, '0a1b2c3d')] },
      ],
      ['is for somebody else on another day', { issueDate: '2026-09-09', customer: { ...emptyParty(), name: 'Jiný' } }],
    ])('takes one that %s than the invoice saved here', (_, change) => {
      const storage = storageWith({
        [DATA_KEY]: text({ ...book(), invoices: [draftOf('002', { items: row('4e5f6a7b') })] }),
      });
      const unsaved = draftOf('002', { items: row('4e5f6a7b'), ...change });
      expect(receiveTransfer(storage, true, came(book('001'), unsaved))).toMatchObject({ draft: 'stored' });
      expect(loadDraft(storage)).toMatchObject(change);
    });

    it('takes one that was finished here on the same day for a customer with another IČO', () => {
      const forCustomer = (ico: string) =>
        draftOf('002', { items: row('4e5f6a7b'), customer: { ...emptyParty(), ico } });
      const storage = storageWith({ [DATA_KEY]: text({ ...book(), invoices: [forCustomer('00001121')] }) });
      expect(receiveTransfer(storage, true, came(book('001'), forCustomer('90000005')))).toMatchObject({
        draft: 'stored',
      });
      expect(loadDraft(storage)?.customer.ico).toBe('90000005');
    });

    it('of twice as many rows is not compared with every invoice here at twice the cost', () => {
      const hex = (n: number) => n.toString(16).padStart(8, '0');
      const saved = Array.from({ length: 300 }, (_, i) =>
        draftOf(`s-${i}`, {
          id: `s-${i}`,
          issueDate: '2026-08-01',
          items: [fixtureItem('Kurz', '1', i + 1, 0, hex(i))],
        }),
      );
      const texts = (rows: number) => {
        const items = Array.from({ length: rows }, (_, i) => fixtureItem('Vývoj', '1', 100, 0, hex(1_000 + i)));
        const storage = storageWith({ [DATA_KEY]: text({ ...book(), invoices: saved }) });
        const stringify = vi.spyOn(JSON, 'stringify');
        receiveTransfer(storage, true, came(emptyAppData(), draftOf('002', { items })));
        const { length } = stringify.mock.calls;
        stringify.mockRestore();
        return length;
      };
      expect(texts(200) / texts(100)).toBeLessThan(1.5);
    });

    it.each<[string, (storage: MemoryStorage) => void, string]>([
      ['another one is written here', (storage) => storage.setItem(DRAFT_KEY, text(filled)), 'draftKept'],
      ['it does not fit', (storage) => storage.failingKeys.add(DRAFT_KEY), 'draftFailed'],
    ])('reports no success when it came alone and %s', (_, prepare, reason) => {
      const storage = storageWith({ [DATA_KEY]: text(book('001')) });
      prepare(storage);
      expect(receiveTransfer(storage, true, came(emptyAppData(), incoming))).toEqual({ result: 'refused', reason });
    });

    it('says apart that it did not fit though the invoices did', () => {
      const storage = storageWith({});
      storage.failingKeys.add(DRAFT_KEY);
      expect(receiveTransfer(storage, true, came(book('001'), incoming))).toMatchObject({
        result: 'stored',
        draft: 'failed',
      });
      expect(storedNumbers(storage)).toEqual(['001']);
    });
  });
});
