import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Invoice } from '../domain/invoice';
import { createBlankInvoice } from '../domain/newInvoice';
import { FakeBrowser, FakeFileHandle, FakeTab, passTime } from '../test/fakeLinkedFile';
import { fixtureInvoice, fixtureProfile } from '../test/invoiceFixture';
import { CURRENT_VERSION, emptyAppData, type AppData } from './appData';
import { DATA_KEY } from './appDataStorage';
import type { AppAction } from './appReducer';
import { MemoryStorage } from './memoryStorage';
import { SYNC_MARKER_KEY } from './syncMarker';
import { linkedFileText, readVector } from './syncVector';

const NOW = '2026-09-02T08:00:00.000Z';

const withInvoices = (...numbers: string[]): AppData => ({
  ...emptyAppData(),
  supplier: fixtureProfile(),
  invoices: numbers.map((number) => fixtureInvoice({ id: number, number })),
});
const saveInvoice = (number: string): AppAction => ({
  type: 'invoice/save',
  invoice: fixtureInvoice({ id: number, number }),
  now: NOW,
  create: true,
});
const text = (data: AppData) => JSON.stringify(data);
const numbersIn = (content: string | null) => (JSON.parse(content ?? '') as AppData).invoices.map((i) => i.number);
const numbersOf = (data: AppData) => data.invoices.map((i) => i.number);

function browserWith(data: AppData): FakeBrowser {
  const storage = new MemoryStorage();
  storage.setItem(DATA_KEY, text(data));
  return new FakeBrowser(storage);
}

const ELSEWHERE = 'eeeeeeee';

/** Puts `data` into the file as another computer that had got the file as it is now; the result is the new content. */
function elsewhere(file: FakeFileHandle, data: AppData): string {
  const had = readVector(file.content ?? '') ?? {};
  file.content = linkedFileText(data, { ...had, [ELSEWHERE]: (had[ELSEWHERE] ?? 0) + 1 });
  return file.content;
}

/** A tab whose data, `001`, is saved in the linked file, which another computer wrote. */
async function linkedTab() {
  const browser = browserWith(withInvoices('001'));
  const file = new FakeFileHandle('data.json');
  elsewhere(file, withInvoices('001'));
  const tab = await new FakeTab(browser).open();
  await tab.link(file);
  return { browser, file, tab };
}

/** Both sides changed since they last agreed: `001, 002` here, `001, 009` in the file. */
async function conflict() {
  const linked = await linkedTab();
  linked.file.content = text(withInvoices('001', '009'));
  linked.tab.change(saveInvoice('002'));
  await passTime(1_500);
  return linked;
}

interface Computer {
  browser: FakeBrowser;
  file: FakeFileHandle;
  tab: FakeTab;
}

/**
 * Computers with the same supplier and no invoice, each linked to its own copy of one backup in a synchronized
 * folder.
 */
async function computers(count: number): Promise<Computer[]> {
  const start = { ...emptyAppData(), supplier: fixtureProfile() };
  const made: Computer[] = [];
  for (let i = 0; i < count; i += 1) {
    const browser = browserWith(start);
    const file = new FakeFileHandle('invoo-data.json', text(start));
    const tab = await new FakeTab(browser).open();
    await tab.link(file);
    made.push({ browser, file, tab });
  }
  return made;
}

/** A computer made by copying the browser profile of another one: its data, and its record of the link. */
async function copyOf(original: Computer): Promise<Computer> {
  const storage = new MemoryStorage();
  for (const key of [DATA_KEY, SYNC_MARKER_KEY]) storage.setItem(key, original.browser.storage.getItem(key) ?? '');
  const browser = new FakeBrowser(storage);
  const file = new FakeFileHandle(original.file.name, original.file.content);
  const link = await original.browser.records.readLink();
  await browser.records.writeLink(link && { ...link, handle: file.asHandle() });
  return { browser, file, tab: await nextVisit(browser) };
}

/** The folder keeps whichever file came last: the copy of one computer replaces the copy of the other. */
async function deliver(from: Computer, to: Computer): Promise<void> {
  to.file.content = from.file.content;
  await to.tab.sync.retry();
}

/** A change made on that computer, and written to its copy of the file. */
async function change({ tab }: Computer, action: AppAction): Promise<void> {
  tab.change(action);
  await passTime(1_500);
}

/** A new invoice for "Odběratel <letter>" as the editor makes and saves it: the next number and a row id of its own. */
function issued(tab: FakeTab, letter: string): AppAction {
  const blank = createBlankInvoice(tab.data, '2026-09-02', () => `row-${letter}`);
  const invoice: Invoice = {
    ...blank,
    customer: { ...blank.customer, name: `Odběratel ${letter}` },
    items: blank.items.map((item) => ({ ...item, description: 'Práce', unitPriceCents: 100_000 })),
  };
  return { type: 'invoice/save', invoice, now: new Date().toISOString(), create: true };
}

const bankCode = (code: string): AppAction => ({
  type: 'supplier/save',
  supplier: fixtureProfile({ bankCode: code }),
  logo: null,
});
const paid: AppAction = { type: 'invoice/setPaid', id: '2026-09-001', paidAt: '2026-09-02' };
const sent: AppAction = { type: 'invoice/setSent', id: '2026-09-001', sentAt: '2026-09-02' };
const customersOf = (data: AppData) => data.invoices.map((invoice) => invoice.customer.name);
const bankOf = ({ tab }: Computer) => tab.data.supplier?.bankCode;

async function nextVisit(browser: FakeBrowser): Promise<FakeTab> {
  const tab = await new FakeTab(browser).open();
  await passTime(1_000);
  return tab;
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(NOW) });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a linked file', () => {
  it('made by the save picker gets the data right away', async () => {
    const tab = await new FakeTab(browserWith(withInvoices('001'))).open();
    const file = new FakeFileHandle('invoo-data.json');
    await tab.link(file, 'new');
    expect(numbersIn(file.content)).toEqual(['001']);
    expect(tab.state).toEqual({ kind: 'saved', name: 'invoo-data.json', savedAt: '2026-09-02T08:00:00.000Z' });
  });

  it('gets a change once the user pauses', async () => {
    const { file, tab } = await linkedTab();
    tab.change(saveInvoice('002'));
    await passTime(1_499);
    expect(numbersIn(file.content)).toEqual(['001']);
    await passTime(1);
    expect(numbersIn(file.content)).toEqual(['002', '001']);
  });

  it('gets a change right away when the page is being left', async () => {
    const { file, tab } = await linkedTab();
    tab.change(saveInvoice('002'));
    tab.sync.flush();
    await passTime(0);
    expect(numbersIn(file.content)).toEqual(['002', '001']);
  });

  it('gets a change made while it was being written', async () => {
    const { file, tab } = await linkedTab();
    file.writeTime = 5_000;
    tab.change(saveInvoice('002'));
    await passTime(1_500);
    tab.change(saveInvoice('003'));
    await passTime(10_000);
    expect(numbersIn(file.content)).toEqual(['003', '002', '001']);
  });

  it('changed elsewhere is loaded on the next visit', async () => {
    const { browser, file, tab } = await linkedTab();
    tab.close();
    elsewhere(file, withInvoices('001', '002'));
    const next = await nextVisit(browser);
    expect(numbersOf(next.data)).toEqual(['001', '002']);
    expect(next.loadedFrom).toEqual(['data.json']);
  });

  it('leaves the version it replaced to be downloaded', async () => {
    const { browser, file, tab } = await linkedTab();
    elsewhere(file, withInvoices('001', '002'));
    await tab.sync.retry();
    expect(tab.sync.getState().replaced?.source).toBe('browser');
    expect(numbersIn(browser.records.replaced?.text ?? null)).toEqual(['001']);
  });

  it('is forgotten without a change of the file or the data', async () => {
    const { browser, file, tab } = await linkedTab();
    await tab.sync.unlink();
    tab.change(saveInvoice('002'));
    await passTime(1_500);
    expect(tab.state).toEqual({ kind: 'off' });
    expect(numbersIn(file.content)).toEqual(['001']);
    expect(numbersOf(tab.data)).toEqual(['002', '001']);
    expect(browser.records.link).toBeNull();
  });
});

describe('a conflict', () => {
  it('writes nothing, and later changes stay here', async () => {
    const { file, tab } = await conflict();
    tab.change(saveInvoice('003'));
    await passTime(60_000);
    expect(tab.state.kind).toBe('conflict');
    expect(numbersIn(file.content)).toEqual(['001', '009']);
    expect(numbersOf(tab.data)).toEqual(['003', '002', '001']);
  });

  it('solved for the browser keeps the version of the file', async () => {
    const { browser, file, tab } = await conflict();
    expect(await tab.sync.resolve('browser')).toEqual({ result: 'applied', kept: true });
    expect(numbersIn(file.content)).toEqual(['002', '001']);
    expect(tab.downloads).toEqual([{ text: text(withInvoices('001', '009')), source: 'file' }]);
    expect(browser.records.replaced).toMatchObject({ text: text(withInvoices('001', '009')), source: 'file' });
  });

  it('solved for the file keeps the version of the browser', async () => {
    const { browser, tab } = await conflict();
    expect(await tab.sync.resolve('file')).toEqual({ result: 'applied', kept: true });
    expect(numbersOf(tab.data)).toEqual(['001', '009']);
    expect(tab.downloads.map((d) => [d.source, numbersIn(d.text)])).toEqual([['browser', ['002', '001']]]);
    expect(numbersIn(browser.records.replaced?.text ?? null)).toEqual(['002', '001']);
  });

  it('shows the file again instead of overwriting content the user has not seen', async () => {
    const { file, tab } = await conflict();
    file.content = text(withInvoices('001', '010'));
    expect(await tab.sync.resolve('browser')).toEqual({ result: 'changed' });
    expect(numbersIn(file.content)).toEqual(['001', '010']);
    expect(tab.state).toMatchObject({ kind: 'conflict', fileText: file.content });
  });

  it.each<[string, (file: FakeFileHandle) => void]>([
    ['missing', (file) => (file.content = null)],
    ['unreadable', (file) => (file.failRead = new DOMException('', 'NotReadableError'))],
  ])('answered while the file is %s shows what is wrong with the file', async (problem, lose) => {
    const { file, tab } = await conflict();
    lose(file);
    expect(await tab.sync.resolve('file')).toEqual({ result: 'failed' });
    expect(tab.state).toMatchObject({ kind: 'problem', problem });
    expect(numbersOf(tab.data)).toEqual(['002', '001']);
  });

  it('changes nothing when the other version cannot be kept', async () => {
    const { browser, file, tab } = await conflict();
    browser.records.refuseReplaced = true;
    expect(await tab.sync.resolve('file')).toEqual({ result: 'notKept' });
    expect(numbersOf(tab.data)).toEqual(['002', '001']);
    expect(numbersIn(file.content)).toEqual(['001', '009']);
    expect(tab.downloads).toEqual([]);
  });
});

describe('browser data that lost its history', () => {
  it.each([
    ['is gone', (storage: MemoryStorage) => storage.removeItem(SYNC_MARKER_KEY)],
    ['is an older one', (storage: MemoryStorage) => storage.setItem(SYNC_MARKER_KEY, 'older')],
  ])('asks before saving when the marker next to it %s', async (_case, rollBack) => {
    const { browser, file, tab } = await linkedTab();
    tab.close();
    browser.storage.setItem(DATA_KEY, text(withInvoices('000')));
    rollBack(browser.storage);
    const next = await nextVisit(browser);
    expect(next.state.kind).toBe('conflict');
    expect(numbersIn(file.content)).toEqual(['001']);
  });

  it('asks, also after a reload, when it was unreadable and an invoice was added since', async () => {
    const { browser, file, tab } = await linkedTab();
    tab.close();
    browser.storage.setItem(DATA_KEY, '{broken');
    const recovered = new FakeTab(browser);
    file.permission = 'prompt';
    await recovered.open();
    recovered.change(saveInvoice('002'));
    file.permission = 'granted';
    await passTime(3_000);
    expect(recovered.state.kind).toBe('conflict');
    recovered.close();
    expect((await nextVisit(browser)).state.kind).toBe('conflict');
    expect(numbersIn(file.content)).toEqual(['001']);
  });

  it('is loaded from the file when nothing is left here', async () => {
    const { browser, tab } = await linkedTab();
    tab.close();
    browser.storage.clear();
    expect(numbersOf((await nextVisit(browser)).data)).toEqual(['001']);
  });

  it('is loaded again on the next visit when the browser refused to store it', async () => {
    const { browser, file, tab } = await linkedTab();
    elsewhere(file, withInvoices('001', '002'));
    browser.storage.failingKeys.add(DATA_KEY);
    await tab.sync.retry();
    expect(tab.state).toEqual({ kind: 'paused', name: 'data.json', gone: false });
    tab.close();
    browser.storage.failingKeys.clear();
    const next = await nextVisit(browser);
    expect(numbersOf(next.data)).toEqual(['001', '002']);
    expect(numbersIn(file.content)).toEqual(['001', '002']);
  });
});

describe('browser data removed while the page is open', () => {
  it.each([
    ['with the whole storage', (storage: MemoryStorage) => storage.clear()],
    ['alone', (storage: MemoryStorage) => storage.removeItem(DATA_KEY)],
  ])('%s never lets a later edit or reload overwrite the file', async (_case, lose) => {
    const { browser, file, tab } = await linkedTab();
    const untouched = file.content;
    lose(browser.storage);
    await tab.sync.retry();
    expect(tab.state).toEqual({ kind: 'paused', name: 'data.json', gone: true });
    tab.change(saveInvoice('002'));
    await passTime(3_000);
    expect(tab.state.kind).toBe('conflict');
    tab.close();
    const next = await nextVisit(browser);
    next.change(saveInvoice('003'));
    await passTime(3_000);
    expect(next.state.kind).toBe('conflict');
    expect(file.content).toBe(untouched);
  });

  it('leads to a question also when an invoice is added after a reload, before the file may be read', async () => {
    const { browser, file, tab } = await linkedTab();
    const untouched = file.content;
    tab.close();
    browser.storage.removeItem(DATA_KEY);
    file.permission = 'prompt';
    const next = await nextVisit(browser);
    next.change(saveInvoice('002'));
    await passTime(1_500);
    await next.sync.allow();
    await passTime(1_000);
    expect(next.state.kind).toBe('conflict');
    expect(file.content).toBe(untouched);
  });

  it('while the file is being written leaves no marker behind', async () => {
    const { browser, file, tab } = await linkedTab();
    file.duringWrite = () => browser.storage.removeItem(DATA_KEY);
    tab.change(saveInvoice('002'));
    await passTime(1_500);
    expect(tab.state).toMatchObject({ kind: 'paused', gone: true });
    expect(browser.storage.getItem(SYNC_MARKER_KEY)).toBeNull();
  });
});

describe('a question about a side without any data', () => {
  it('is not answered by an edit or a reload when it is this side', async () => {
    const { browser, file, tab } = await linkedTab();
    tab.change({ type: 'backup/restore', data: emptyAppData() });
    await passTime(1_500);
    expect(tab.state.kind).toBe('conflict');
    tab.change(saveInvoice('002'));
    await passTime(1_500);
    tab.close();
    const next = await nextVisit(browser);
    next.change(saveInvoice('003'));
    await passTime(1_500);
    expect(next.state.kind).toBe('conflict');
    expect(numbersIn(file.content)).toEqual(['001']);
  });

  it('is not answered by a new invoice in the file', async () => {
    const { file, tab } = await linkedTab();
    file.content = text(emptyAppData());
    await tab.sync.retry();
    file.content = text(withInvoices('001', '009'));
    await tab.sync.retry();
    expect(tab.state.kind).toBe('conflict');
    expect(numbersOf(tab.data)).toEqual(['001']);
  });

  it('is closed by the choice, and the file follows the data again', async () => {
    const { file, tab } = await linkedTab();
    file.content = text(emptyAppData());
    await tab.sync.retry();
    await tab.sync.resolve('browser');
    tab.change(saveInvoice('002'));
    await passTime(1_500);
    expect(tab.state.kind).toBe('saved');
    expect(numbersIn(file.content)).toEqual(['002', '001']);
  });
});

describe('a file overwritten by another computer', () => {
  it('that made a new one over it does not take the invoices away here', async () => {
    const here = await new FakeTab(browserWith(withInvoices('001', '002', '003'))).open();
    const file = new FakeFileHandle('invoo-data.json');
    await here.link(file, 'new');
    // The save picker of the other browser empties the file.
    file.content = '';
    const there = await new FakeTab(browserWith(emptyAppData())).open();
    await there.link(file, 'new');
    await here.sync.retry();
    there.change(saveInvoice('101'));
    await passTime(1_500);
    await here.sync.retry();
    there.change(saveInvoice('102'));
    await passTime(1_500);
    await here.sync.retry();
    expect(numbersIn(file.content)).toEqual(['102', '101']);
    expect(here.state.kind).toBe('conflict');
    expect(numbersOf(here.data)).toEqual(['001', '002', '003']);
  });

  it('with a plain backup is asked about, and says so', async () => {
    const { file, tab } = await linkedTab();
    file.content = text(withInvoices('101'));
    await tab.sync.retry();
    expect(tab.state).toMatchObject({ kind: 'conflict', foreign: true });
    expect(numbersOf(tab.data)).toEqual(['001']);
  });

  it('with a plain backup the user then chose is not replaced by a file written without that backup', async () => {
    const [here, there] = await computers(2);
    await change(here!, issued(here!.tab, 'A'));
    await deliver(here!, there!);
    here!.file.content = text(withInvoices('101'));
    await here!.tab.sync.retry();
    await here!.tab.sync.resolve('file');
    await change(there!, bankCode('2010'));
    await deliver(there!, here!);
    expect(here!.tab.state).toMatchObject({ kind: 'conflict', foreign: true });
    expect(numbersOf(here!.tab.data)).toEqual(['101']);
  });
});

describe('two computers that issued an invoice under the same number', () => {
  async function bothIssued() {
    const [here, there] = await computers(2);
    await change(here!, issued(here!.tab, 'A'));
    await change(there!, issued(there!.tab, 'B'));
    return { here: here!, there: there! };
  }

  it('are asked which one holds', async () => {
    const { here, there } = await bothIssued();
    await deliver(there, here);
    expect(here.tab.state).toMatchObject({ kind: 'conflict', foreign: true });
  });

  it('keep the invoice issued here through two changes of the file', async () => {
    const { here, there } = await bothIssued();
    await deliver(there, here);
    await change(there, issued(there.tab, 'C'));
    await deliver(there, here);
    expect(customersOf(here.tab.data)).toEqual(['Odběratel A']);
    expect(here.browser.records.replaced).toBeNull();
  });
});

describe('a file written by a computer that had not got the last change made here', () => {
  it('is not loaded over another bank account, however often it comes', async () => {
    const [here, there] = await computers(2);
    await change(here!, bankCode('0300'));
    await change(there!, bankCode('2010'));
    await deliver(there!, here!);
    await change(there!, issued(there!.tab, 'B'));
    await deliver(there!, here!);
    expect(here!.tab.state).toMatchObject({ kind: 'conflict', foreign: true });
    expect(bankOf(here!)).toBe('0300');
    expect(here!.browser.records.replaced).toBeNull();
  });

  it('is not loaded when a third computer wrote it one change behind, on either of the other two', async () => {
    const [first, second, third] = await computers(3);
    await change(first!, issued(first!.tab, 'A'));
    await change(first!, paid);
    await deliver(first!, second!);
    await deliver(first!, third!);
    await change(second!, sent);
    await deliver(second!, first!);
    await change(third!, bankCode('2010'));
    await deliver(third!, first!);
    await deliver(third!, second!);
    const marks = ({ tab }: Computer) => tab.data.invoices.map((invoice) => [invoice.paid, invoice.sentAt]);
    expect([first!.tab.state.kind, second!.tab.state.kind]).toEqual(['conflict', 'conflict']);
    expect([marks(first!), marks(second!)]).toEqual([[[true, '2026-09-02']], [[true, '2026-09-02']]]);
  });

  it('is not loaded when the page was closed before the browser noted the write of that change', async () => {
    const [here, there] = await computers(2);
    await change(here!, issued(here!.tab, 'A'));
    await deliver(here!, there!);
    here!.browser.storage.failingKeys.add(SYNC_MARKER_KEY);
    await change(here!, paid);
    here!.tab.close();
    here!.browser.storage.failingKeys.clear();
    const next = await nextVisit(here!.browser);
    await change(there!, bankCode('2010'));
    await deliver(there!, { ...here!, tab: next });
    expect(next.state).toMatchObject({ kind: 'conflict', foreign: true });
    expect(next.data.invoices.map((invoice) => invoice.paid)).toEqual([true]);
  });

  it('is not loaded when it is an earlier upload of this browser the cloud brought back', async () => {
    const [here] = await computers(1);
    await change(here!, bankCode('0300'));
    const earlier = here!.file.content;
    await change(here!, bankCode('2010'));
    here!.file.content = earlier;
    await here!.tab.sync.retry();
    expect(here!.tab.state).toMatchObject({ kind: 'conflict', foreign: true });
    expect(bankOf(here!)).toBe('2010');
  });

  it('is not loaded after a write here that was cut short and written again with other data', async () => {
    const [here, third] = await computers(2);
    const before = here!.file.content;
    here!.file.duringWrite = () => (here!.browser.records.refused = true);
    await change(here!, bankCode('0300'));
    await deliver(here!, third!);
    here!.browser.records.refused = false;
    here!.file.content = before;
    await change(here!, bankCode('2010'));
    await change(third!, issued(third!.tab, 'C'));
    await deliver(third!, here!);
    expect(here!.tab.state).toMatchObject({ kind: 'conflict', foreign: true });
    expect(bankOf(here!)).toBe('2010');
  });

  it('is not loaded elsewhere after this browser lost its data and took them from an older file', async () => {
    const [here, there, third] = await computers(3);
    await change(here!, issued(here!.tab, 'A'));
    await deliver(here!, third!);
    await change(there!, bankCode('2010'));
    here!.tab.close();
    here!.browser.storage.clear();
    here!.file.content = there!.file.content;
    const next = await nextVisit(here!.browser);
    await change({ ...here!, tab: next }, issued(next, 'B'));
    await deliver(here!, third!);
    expect(third!.tab.state).toMatchObject({ kind: 'conflict', foreign: true });
    expect(customersOf(third!.tab.data)).toEqual(['Odběratel A']);
  });
});

describe('a file written by a computer that had got the last change made here', () => {
  it('is loaded with a later edit of the invoice issued here', async () => {
    const [here, there] = await computers(2);
    await change(here!, issued(here!.tab, 'A'));
    await deliver(here!, there!);
    const [invoice] = there!.tab.data.invoices;
    const edited = { ...invoice!, note: 'Doplněno jinde' };
    await change(there!, { type: 'invoice/save', invoice: edited, now: new Date().toISOString(), create: false });
    await deliver(there!, here!);
    expect(here!.tab.state.kind).toBe('saved');
    expect(here!.tab.data.invoices.map((i) => i.note)).toEqual(['Doplněno jinde']);
  });

  it('is loaded without the invoice issued here that was deleted there', async () => {
    const [here, there] = await computers(2);
    await change(here!, issued(here!.tab, 'A'));
    await deliver(here!, there!);
    await change(there!, { type: 'invoice/delete', id: '2026-09-001' });
    await deliver(there!, here!);
    expect(here!.tab.state.kind).toBe('saved');
    expect(here!.tab.data.invoices).toEqual([]);
  });

  it('is loaded also when it takes a change made here back', async () => {
    const [here, there] = await computers(2);
    await change(here!, bankCode('0300'));
    await deliver(here!, there!);
    await change(there!, bankCode('0800'));
    await deliver(there!, here!);
    expect(here!.tab.state.kind).toBe('saved');
    expect(bankOf(here!)).toBe('0800');
  });
});

describe('two computers after a question was answered on one of them', () => {
  async function asked() {
    const [here, there] = await computers(2);
    await change(here!, bankCode('0300'));
    await change(there!, bankCode('2010'));
    await deliver(there!, here!);
    return { here: here!, there: there! };
  }

  it('for the browser: the other one loads that version without a question', async () => {
    const { here, there } = await asked();
    await here.tab.sync.resolve('browser');
    await deliver(here, there);
    expect(there.tab.state.kind).toBe('saved');
    expect(bankOf(there)).toBe('0300');
  });

  it('for the file: the other one loads what is changed here next without a question', async () => {
    const { here, there } = await asked();
    await here.tab.sync.resolve('file');
    await change(here, issued(here.tab, 'A'));
    await deliver(here, there);
    expect(there.tab.state.kind).toBe('saved');
    expect(customersOf(there.tab.data)).toEqual(['Odběratel A']);
  });

  it('for the file: what the other one changes next is loaded here without a question', async () => {
    const { here, there } = await asked();
    await here.tab.sync.resolve('file');
    await deliver(here, there);
    await change(there, bankCode('0800'));
    await deliver(there, here);
    expect(here.tab.state.kind).toBe('saved');
    expect(bankOf(here)).toBe('0800');
  });
});

describe('a version of the file chosen on one of three computers', () => {
  it('is loaded without a question by the computer whose change was given up', async () => {
    const [first, second, third] = await computers(3);
    await change(first!, issued(first!.tab, 'A'));
    await deliver(first!, second!);
    await deliver(first!, third!);
    await change(second!, paid);
    await deliver(second!, first!);
    await change(third!, sent);
    await deliver(third!, first!);
    await first!.tab.sync.resolve('file');
    await deliver(first!, second!);
    expect(second!.tab.state.kind).toBe('saved');
    expect(second!.tab.data.invoices.map((invoice) => [invoice.paid, invoice.sentAt])).toEqual([[false, '2026-09-02']]);
  });
});

describe('the version of the file, chosen in a conflict', () => {
  it.each<[string, (linked: Awaited<ReturnType<typeof conflict>>) => Promise<FakeTab>]>([
    [
      'stays chosen in this tab',
      async ({ tab }) => {
        await passTime(30_000);
        return tab;
      },
    ],
    [
      'stays chosen on the next visit, when the page was closed at that moment',
      ({ browser, tab }) => {
        tab.close();
        return nextVisit(browser);
      },
    ],
  ])('%s when the file refuses to be written', async (_case, later) => {
    const linked = await conflict();
    linked.file.failWrite = new DOMException('', 'NoModificationAllowedError');
    expect(await linked.tab.sync.resolve('file')).toEqual({ result: 'applied', kept: true });
    linked.file.failWrite = null;
    const tab = await later(linked);
    expect(tab.state.kind).toBe('saved');
    expect(numbersOf(tab.data)).toEqual(['001', '009']);
    expect(numbersIn(linked.browser.records.replaced?.text ?? null)).toEqual(['002', '001']);
  });

  it('stays chosen when the page is closed right after the file was written', async () => {
    const { browser, file, tab } = await conflict();
    file.duringWrite = () => (browser.records.refused = true);
    await tab.sync.resolve('file');
    tab.close();
    browser.records.refused = false;
    const next = await nextVisit(browser);
    expect(next.state.kind).toBe('saved');
    expect(numbersOf(next.data)).toEqual(['001', '009']);
    expect(numbersIn(file.content)).toEqual(['001', '009']);
  });

  /** Both sides changed, and the file changes once more while the choice of its version is being written. */
  async function overtaken(write: (file: FakeFileHandle) => void) {
    const { file, tab } = await linkedTab();
    elsewhere(file, withInvoices('001', '009'));
    tab.change(saveInvoice('002'));
    await passTime(1_500);
    file.duringWrite = () => write(file);
    const outcome = await tab.sync.resolve('file');
    await tab.sync.retry();
    return { outcome, tab };
  }

  it('is followed by what a computer that had it wrote into the file at that very moment', async () => {
    const { outcome, tab } = await overtaken((file) => elsewhere(file, withInvoices('001', '009', '010')));
    expect(outcome).toEqual({ result: 'applied', kept: true });
    expect(tab.state.kind).toBe('saved');
    expect(numbersOf(tab.data)).toEqual(['001', '009', '010']);
  });

  it('is not replaced by what a computer that had not got it wrote into the file at that very moment', async () => {
    const behind = linkedFileText(withInvoices('001', '010'), { [ELSEWHERE]: 1, dddddddd: 1 });
    const { tab } = await overtaken((file) => (file.content = behind));
    expect(tab.state).toMatchObject({ kind: 'conflict', foreign: true });
    expect(numbersOf(tab.data)).toEqual(['001', '009']);
  });
});

describe('a browser profile copied to another computer', () => {
  async function copied() {
    const [original] = await computers(1);
    await change(original!, issued(original!.tab, 'A'));
    const copy = await copyOf(original!);
    await change(copy, paid);
    await change(original!, bankCode('0300'));
    await change(original!, bankCode('2010'));
    await deliver(original!, copy);
    return { original: original!, copy };
  }

  it('is asked before a file of the original replaces what the copy saved', async () => {
    const { copy } = await copied();
    expect(copy.tab.state).toMatchObject({ kind: 'conflict', foreign: true });
    expect(copy.tab.data.invoices.map((invoice) => invoice.paid)).toEqual([true]);
  });

  it('writes on under an id of its own, so the two follow each other again', async () => {
    const { original, copy } = await copied();
    await copy.tab.sync.resolve('browser');
    await deliver(copy, original);
    await change(original, bankCode('0800'));
    await deliver(original, copy);
    expect([original.tab.state.kind, copy.tab.state.kind]).toEqual(['saved', 'saved']);
    expect([bankOf(original), bankOf(copy)]).toEqual(['0800', '0800']);
    expect(copy.tab.data.invoices.map((invoice) => invoice.paid)).toEqual([true]);
  });
});

describe('a copied browser profile whose record alone names a later write of the original', () => {
  it('writes on under an id of its own', async () => {
    const [original] = await computers(1);
    await change(original!, issued(original!.tab, 'A'));
    const copy = await copyOf(original!);
    const earlier = original!.file.content;
    await change(original!, paid);
    copy.tab.change(paid);
    await deliver(original!, copy);
    copy.file.content = earlier;
    await copy.tab.sync.retry();
    await copy.tab.sync.resolve('browser');
    await deliver(copy, original!);
    await change(original!, bankCode('0800'));
    await deliver(original!, copy);
    expect(copy.tab.state.kind).toBe('saved');
    expect(bankOf(copy)).toBe('0800');
  });
});

describe('a link the browser forgot', () => {
  it('is reported, and can be let go', async () => {
    const { browser, tab } = await linkedTab();
    tab.close();
    browser.records.link = null;
    const next = await nextVisit(browser);
    expect(next.state).toEqual({ kind: 'forgotten' });
    await next.sync.unlink();
    await next.sync.retry();
    expect(next.state).toEqual({ kind: 'off' });
  });
});

describe('a file read that never ends', () => {
  it('is given up, reported, and the file can be unlinked', async () => {
    const { file, tab } = await linkedTab();
    file.stuck = true;
    void tab.sync.retry();
    await passTime(30_000);
    expect(tab.state).toMatchObject({ kind: 'problem', problem: 'unreadable' });
    await tab.sync.unlink();
    expect(tab.state).toEqual({ kind: 'off' });
  });
});

describe('a form opened on the current data', () => {
  it('holds back the load and any write until it is closed', async () => {
    const { file, tab } = await linkedTab();
    const release = tab.sync.holdLoad();
    const newer = elsewhere(file, withInvoices('001', '002'));
    await tab.sync.retry();
    expect(tab.state).toEqual({ kind: 'waiting', name: 'data.json' });
    expect(numbersOf(tab.data)).toEqual(['001']);
    expect(file.content).toBe(newer);
    release();
    await passTime(0);
    expect(numbersOf(tab.data)).toEqual(['001', '002']);
  });

  it('holds back a load already under way', async () => {
    const { browser, file, tab } = await linkedTab();
    browser.records.onReplaced = () => tab.sync.holdLoad();
    elsewhere(file, withInvoices('001', '002'));
    await tab.sync.retry();
    expect(tab.state.kind).toBe('waiting');
    expect(numbersOf(tab.data)).toEqual(['001']);
  });

  it('holds back a load in another tab too', async () => {
    const { browser, file, tab } = await linkedTab();
    const other = await new FakeTab(browser).open();
    const release = tab.sync.holdLoad();
    elsewhere(file, withInvoices('001', '002'));
    await other.sync.retry();
    expect(other.state.kind).toBe('waiting');
    expect(numbersOf(other.data)).toEqual(['001']);
    release();
    await passTime(30_000);
    expect(numbersOf(other.data)).toEqual(['001', '002']);
  });

  it('holds back the first load of a file just linked', async () => {
    const browser = browserWith(emptyAppData());
    const tab = await new FakeTab(browser).open();
    const release = tab.sync.holdLoad();
    await tab.link(new FakeFileHandle('data.json', text(withInvoices('001'))));
    expect(tab.state).toEqual({ kind: 'waiting', name: 'data.json' });
    expect(numbersOf(tab.data)).toEqual([]);
    release();
    await passTime(0);
    expect(numbersOf(tab.data)).toEqual(['001']);
  });

  it.each(['the same tab', 'another tab'])(
    'in %s refuses the version of the file until it is closed',
    async (where) => {
      const { browser, file, tab } = await conflict();
      const other = await new FakeTab(browser).open();
      const release = (where === 'another tab' ? other : tab).sync.holdLoad();
      expect(await tab.sync.resolve('file')).toEqual({ result: 'held' });
      expect(tab.state.kind).toBe('conflict');
      expect(numbersOf(tab.data)).toEqual(['002', '001']);
      expect(numbersIn(file.content)).toEqual(['001', '009']);
      expect(tab.downloads).toEqual([]);
      expect(browser.records.replaced).toBeNull();
      release();
      await passTime(0);
      expect(await tab.sync.resolve('file')).toEqual({ result: 'applied', kept: true });
      expect(numbersOf(tab.data)).toEqual(['001', '009']);
    },
  );

  it('opened while the version of the file is being applied stops it', async () => {
    const { browser, tab } = await conflict();
    browser.records.onReplaced = () => tab.sync.holdLoad();
    expect(await tab.sync.resolve('file')).toEqual({ result: 'held' });
    expect(numbersOf(tab.data)).toEqual(['002', '001']);
    expect(tab.downloads).toEqual([]);
  });

  it('does not hold back the version of the browser', async () => {
    const { file, tab } = await conflict();
    tab.sync.holdLoad();
    expect(await tab.sync.resolve('browser')).toEqual({ result: 'applied', kept: true });
    expect(numbersIn(file.content)).toEqual(['002', '001']);
  });

  it('ends in a question with both versions when it was saved meanwhile', async () => {
    const { file, tab } = await linkedTab();
    const release = tab.sync.holdLoad();
    file.content = text(withInvoices('001', '009'));
    await tab.sync.retry();
    tab.change(saveInvoice('002'));
    release();
    await passTime(1_500);
    expect(tab.state.kind).toBe('conflict');
    expect(numbersOf(tab.data)).toEqual(['002', '001']);
    expect(numbersIn(file.content)).toEqual(['001', '009']);
  });
});

describe('two tabs', () => {
  it('end with one content and no question', async () => {
    const { browser, file, tab } = await linkedTab();
    const other = await new FakeTab(browser).open();
    tab.change(saveInvoice('002'));
    other.change(saveInvoice('003'));
    await passTime(1_500);
    tab.sync.localChanged();
    await passTime(1_500);
    expect(numbersIn(file.content)).toEqual(['003', '002', '001']);
    expect([tab.state.kind, other.state.kind]).toEqual(['saved', 'saved']);
    expect(numbersOf(tab.data)).toEqual(['003', '002', '001']);
  });

  it('do not ask while the data the other one saved is not visible here yet', async () => {
    const { browser, file, tab } = await linkedTab();
    const saved = text(withInvoices('001', '002'));
    file.content = saved;
    const link = { id: 'other', handle: file.asHandle(), name: file.name, base: saved, savedAt: NOW, pending: false };
    await browser.records.writeLink({ ...link, writer: ELSEWHERE, counter: 1, seen: { [ELSEWHERE]: 1 } });
    await tab.sync.retry();
    expect(tab.state.kind).toBe('saved');
    browser.storage.setItem(DATA_KEY, saved);
    browser.storage.setItem(SYNC_MARKER_KEY, 'other');
    await passTime(1_000);
    expect(tab.state.kind).toBe('saved');
    expect(numbersOf(tab.data)).toEqual(['001', '002']);
  });
});

describe('a file out of reach', () => {
  it.each(['prompt', 'denied'] as const)('with the permission %s keeps the data here', async (permission) => {
    const { file, tab } = await linkedTab();
    file.permission = permission;
    tab.change(saveInvoice('002'));
    await passTime(1_500);
    expect(tab.state).toEqual({ kind: 'permission', name: 'data.json', permission });
    expect(numbersOf(tab.data)).toEqual(['002', '001']);
  });

  it('is saved once the user allows it again', async () => {
    const { file, tab } = await linkedTab();
    file.permission = 'prompt';
    tab.change(saveInvoice('002'));
    await passTime(1_500);
    await tab.sync.allow();
    expect(tab.state.kind).toBe('saved');
    expect(numbersIn(file.content)).toEqual(['002', '001']);
  });

  it('stays as it was when the permission is taken away during a write', async () => {
    const { file, tab } = await linkedTab();
    file.duringWrite = () => (file.permission = 'prompt');
    tab.change(saveInvoice('002'));
    await passTime(1_500);
    expect(tab.state).toEqual({ kind: 'permission', name: 'data.json', permission: 'prompt' });
    expect(numbersIn(file.content)).toEqual(['001']);
  });

  it('is reported as missing and never made again', async () => {
    const { file, tab } = await linkedTab();
    file.content = null;
    tab.change(saveInvoice('002'));
    await passTime(1_500);
    expect(tab.state).toMatchObject({ kind: 'problem', problem: 'missing' });
    expect(file.content).toBeNull();
    expect(numbersOf(tab.data)).toEqual(['002', '001']);
  });

  it('locked by another program is saved by a later attempt', async () => {
    const { file, tab } = await linkedTab();
    file.failWrite = new DOMException('', 'NoModificationAllowedError');
    tab.change(saveInvoice('002'));
    await passTime(1_500);
    expect(tab.state).toMatchObject({ kind: 'problem', problem: 'write' });
    file.failWrite = null;
    await passTime(30_000);
    expect(tab.state.kind).toBe('saved');
    expect(numbersIn(file.content)).toEqual(['002', '001']);
  });

  it('is left alone when the browser refuses to remember it', async () => {
    const { browser, file, tab } = await linkedTab();
    tab.close();
    browser.records.refused = true;
    const next = await nextVisit(browser);
    next.change(saveInvoice('002'));
    await passTime(1_500);
    expect(next.state).toEqual({ kind: 'unavailable', linked: true });
    expect(numbersOf(next.data)).toEqual(['002', '001']);
    expect(numbersIn(file.content)).toEqual(['001']);
  });
});

describe('a file without readable data', () => {
  it.each([
    ['empty', ''],
    ['invalid', '{"version":'],
  ])('that is %s is overwritten only after the user agrees', async (problem, content) => {
    const { file, tab } = await linkedTab();
    file.content = content;
    tab.change(saveInvoice('002'));
    await passTime(60_000);
    expect(tab.state).toMatchObject({ kind: 'problem', problem });
    expect(file.content).toBe(content);
    expect(numbersOf(tab.data)).toEqual(['002', '001']);
    await tab.sync.resolve('browser');
    expect(numbersIn(file.content)).toEqual(['002', '001']);
  });
});

describe('a browser storage that does not hold the data', () => {
  it.each([
    ['refuses writes', '{broken', true],
    ['holds data of a newer Invoo', JSON.stringify({ ...withInvoices('005'), version: CURRENT_VERSION + 1 }), false],
  ])('because it %s never touches the file', async (_case, stored, refuses) => {
    const { browser, file, tab } = await linkedTab();
    tab.close();
    browser.storage.setItem(DATA_KEY, stored);
    browser.storage.failWrites = refuses;
    const next = await nextVisit(browser);
    next.change(saveInvoice('002'));
    await passTime(1_500);
    expect(next.state).toEqual({ kind: 'paused', name: 'data.json', gone: false });
    expect(numbersIn(file.content)).toEqual(['001']);
  });
});
