import { describe, expect, it } from 'vitest';
import { emptyParty } from '../domain/invoice';
import { fixtureInvoice, fixtureItem, fixtureProfile } from '../test/invoiceFixture';
import { olderAppData } from '../test/olderAppData';
import { storageSnapshot } from '../test/storageSnapshot';
import { emptyAppData, type AppData } from './appData';
import { MemoryStorage } from './memoryStorage';
import { leftAside, readOldData, readStoredTexts } from './oldAddressData';

const withInvoice = (number: string): AppData => ({
  ...emptyAppData(),
  invoices: [fixtureInvoice({ id: number, number })],
});
const text = (data: object) => JSON.stringify(data);
const CORRUPT = '{"version":2,"invoices":"broken"';
const NEWER = text({ ...withInvoice('001'), version: 99 });
const BLANK_DRAFT = fixtureInvoice({ customer: emptyParty(), items: [fixtureItem('', '1', 0)] });

const v1Invoice = (number: string) => ({
  number,
  issueDate: '2026-09-02',
  dueDate: '2026-09-16',
  variableSymbol: '1',
  bankAccount: '19-2000145399/0800',
  paymentMethod: 'Převodem',
  supplier: { name: 'Ukázka s.r.o.', street: '', city: '', ico: '00001121', dic: '' },
  vatPayer: false,
  registryNote: '',
  customer: { name: 'Odběratel Test a.s.', street: '', city: '', ico: '', dic: '' },
  items: [{ quantity: '3', unit: 'ks', description: 'Kus', unitPrice: '10' }],
});
const V1 = text({
  version: 1,
  customers: [],
  items: [],
  invoices: [{ ...v1Invoice('2025-001'), savedAt: 'a', paid: false }],
});

function storageWith(entries: Record<string, string>): MemoryStorage {
  const storage = new MemoryStorage();
  for (const [key, value] of Object.entries(entries)) storage.setItem(key, value);
  return storage;
}

describe('readStoredTexts', () => {
  it('takes the data and drafts, and nothing of Google Drive or the linked file', () => {
    const data = {
      'invoo.data.v3': 'a',
      'invoo.data.v2': 'b',
      'invokit.data.v1': 'c',
      'invoo.draft.v3': 'd',
      'invoo.draft.v2': 'e',
      'invokit.draft.v1': 'f',
    };
    const storage = storageWith({
      ...data,
      'invoo.drive.access.v1': 'secret',
      'invoo.drive.renewal.v1': 'secret',
      'invoo.drive.signIn.v1': 'secret',
      'invoo.linkedFile.v1': 'secret',
      'invoo.data.v3.broken': 'g',
    });
    expect(readStoredTexts(storage)).toEqual(data);
  });
});

describe('readOldData', () => {
  it.each<[string, Record<string, string>, string, string | undefined]>([
    [
      'the current data and draft',
      { 'invoo.data.v3': text(withInvoice('001')), 'invoo.draft.v3': text(fixtureInvoice({ number: '002' })) },
      '001',
      '002',
    ],
    ['the data of before version 3', { 'invoo.data.v2': olderAppData(withInvoice('001')) }, '001', undefined],
    [
      'the data of before the rename with its draft',
      { 'invokit.data.v1': V1, 'invokit.draft.v1': text(v1Invoice('2025-002')) },
      '2025-001',
      '2025-002',
    ],
    [
      'the current data rather than older data next to it',
      { 'invoo.data.v3': text(withInvoice('001')), 'invoo.data.v2': olderAppData(withInvoice('deleted since')) },
      '001',
      undefined,
    ],
  ])('reads %s', (_, texts, number, draft) => {
    const old = readOldData(texts);
    expect(old.state).toBe('ok');
    expect(old.data.invoices.map((invoice) => invoice.number)).toEqual([number]);
    expect(old.draft?.number).toBe(draft);
  });

  it.each<[string, string, Record<string, string>]>([
    ['empty', 'nothing', {}],
    ['empty', 'no data and a draft nobody filled in', { 'invoo.draft.v3': text(BLANK_DRAFT) }],
    ['ok', 'no data and a draft with a customer', { 'invoo.draft.v3': text(fixtureInvoice()) }],
    ['ok', 'the profile alone', { 'invoo.data.v3': text({ ...emptyAppData(), supplier: fixtureProfile() }) }],
    ['unreadable', 'damaged data', { 'invoo.data.v3': CORRUPT }],
    ['newer', 'data of a newer Invoo', { 'invoo.data.v3': NEWER }],
    ['tooLarge', 'texts over 10 MB together', { 'invoo.data.v3': 'x'.repeat(6e6), 'invoo.data.v2': 'x'.repeat(6e6) }],
  ])('says %s for %s', (state, _, texts) => {
    expect(readOldData(texts).state).toBe(state);
  });
});

describe('leftAside', () => {
  it('offers damaged data once with its older copies, and the data of an older tab', () => {
    const older = olderAppData(withInvoice('older tab'));
    const storage = storageWith({
      'invoo.data.v3': CORRUPT,
      'invoo.data.v3.broken': CORRUPT,
      'invoo.data.v2.broken': 'older damage',
      'invoo.data.v2': older,
    });
    expect(leftAside(storage)).toEqual([
      { kind: 'unreadable', text: CORRUPT },
      { kind: 'unreadable', text: 'older damage' },
      { kind: 'olderTab', text: older },
    ]);
  });

  it('offers damaged data of before the rename though there is current data', () => {
    const storage = storageWith({ 'invoo.data.v3': text(withInvoice('001')), 'invokit.data.v1': CORRUPT });
    expect(leftAside(storage)).toEqual([{ kind: 'unreadable', text: CORRUPT }]);
  });

  it.each<[string, Record<string, string>, string]>([
    ['the current one', { 'invoo.data.v3': CORRUPT, 'invoo.draft.v3': text(fixtureInvoice({ number: '009' })) }, '009'],
    ['one of before the rename', { 'invokit.data.v1': CORRUPT, 'invokit.draft.v1': text(v1Invoice('008')) }, '008'],
  ])('with damaged data offers the unsaved invoice too: %s', (_, entries, number) => {
    const draft = leftAside(storageWith(entries)).find(({ kind }) => kind === 'draft');
    expect(JSON.parse(draft?.text ?? '{}')).toMatchObject({ number });
  });

  it('offers nothing of what the transfer takes', () => {
    expect(leftAside(storageWith({ 'invoo.data.v2': olderAppData(withInvoice('001')) }))).toEqual([]);
  });
});

it.each<[string, Record<string, string>]>([
  ['damaged data', { 'invoo.data.v3': CORRUPT }],
  ['data of before the rename', { 'invokit.data.v1': V1, 'invokit.draft.v1': text(v1Invoice('2025-002')) }],
  ['data of before version 3', { 'invoo.data.v2': olderAppData(withInvoice('001')) }],
  ['nothing', {}],
])('looking at the old address leaves %s as it was', (_, entries) => {
  const storage = storageWith(entries);
  readOldData(readStoredTexts(storage));
  leftAside(storage);
  expect(storageSnapshot(storage)).toEqual(entries);
});
