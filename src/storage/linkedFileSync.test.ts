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

/** A tab whose data, `001`, is saved in the linked file. */
async function linkedTab() {
  const browser = browserWith(withInvoices('001'));
  const file = new FakeFileHandle('data.json', text(withInvoices('001')));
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

async function computer(data: AppData, name: string): Promise<Computer> {
  const browser = browserWith(data);
  const file = new FakeFileHandle('invoo-data.json', text(data));
  const tab = await new FakeTab(browser, name).open();
  await tab.link(file);
  return { browser, file, tab };
}

/** Two computers with the same supplier and no invoice, each with its own copy of the file in a synchronized folder. */
async function twoComputers(): Promise<{ here: Computer; there: Computer }> {
  const start = { ...emptyAppData(), supplier: fixtureProfile() };
  return { here: await computer(start, 'here'), there: await computer(start, 'there') };
}

/** The folder keeps whichever file came last: the copy of one computer replaces the copy of the other. */
async function deliver(from: Computer, to: Computer): Promise<void> {
  to.file.content = from.file.content;
  await to.tab.sync.retry();
}

/** A new invoice as the editor makes and saves it: the next number, the id made of it, and a row id of its own. */
function issue(tab: FakeTab, customer: string, row: string): void {
  const blank = createBlankInvoice(tab.data, '2026-09-02', () => row);
  const invoice: Invoice = {
    ...blank,
    customer: { ...blank.customer, name: customer },
    items: blank.items.map((item) => ({ ...item, description: 'Práce', unitPriceCents: 100_000 })),
  };
  tab.change({ type: 'invoice/save', invoice, now: new Date().toISOString(), create: true });
}

const bankCode = (code: string): AppAction => ({
  type: 'supplier/save',
  supplier: fixtureProfile({ bankCode: code }),
  logo: null,
});
const customersOf = (data: AppData) => data.invoices.map((invoice) => invoice.customer.name);

async function nextVisit(browser: FakeBrowser): Promise<FakeTab> {
  const tab = await new FakeTab(browser, 'next').open();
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
    file.content = text(withInvoices('001', '002'));
    const next = await nextVisit(browser);
    expect(numbersOf(next.data)).toEqual(['001', '002']);
    expect(next.loadedFrom).toEqual(['data.json']);
  });

  it('leaves the version it replaced to be downloaded', async () => {
    const { browser, file, tab } = await linkedTab();
    file.content = text(withInvoices('001', '002'));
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
    const recovered = new FakeTab(browser, 'recovered');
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
    file.content = text(withInvoices('001', '002'));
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
    const here = await new FakeTab(browserWith(withInvoices('001', '002', '003')), 'here').open();
    const file = new FakeFileHandle('invoo-data.json');
    await here.link(file, 'new');
    // The save picker of the other browser empties the file.
    file.content = '';
    const there = await new FakeTab(browserWith(emptyAppData()), 'there').open();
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

  it('is asked about by the numbers it lacks', async () => {
    const { file, tab } = await linkedTab();
    file.content = text(withInvoices('101'));
    await tab.sync.retry();
    expect(tab.state).toMatchObject({ kind: 'conflict', gaps: { missing: ['001'] } });
    expect(numbersOf(tab.data)).toEqual(['001']);
  });
});

describe('two computers that issued an invoice under the same number', () => {
  async function bothIssued() {
    const { here, there } = await twoComputers();
    issue(here.tab, 'Odběratel A', 'row-a');
    issue(there.tab, 'Odběratel B', 'row-b');
    await passTime(1_500);
    return { here, there };
  }

  it('are asked about it by the number', async () => {
    const { here, there } = await bothIssued();
    await deliver(there, here);
    expect(here.tab.state).toMatchObject({ kind: 'conflict', gaps: { missing: [], different: ['2026-09-001'] } });
  });

  it('keep the invoice issued here through two changes of the file', async () => {
    const { here, there } = await bothIssued();
    await deliver(there, here);
    issue(there.tab, 'Odběratel C', 'row-c');
    await passTime(1_500);
    await deliver(there, here);
    expect(customersOf(here.tab.data)).toEqual(['Odběratel A']);
    expect(here.browser.records.replaced).toBeNull();
  });
});

describe('a file written by a computer that had not got the last change made here', () => {
  it('is not loaded over a bank account changed here', async () => {
    const { here, there } = await twoComputers();
    here.tab.change(bankCode('0100'));
    issue(there.tab, 'Odběratel B', 'row-b');
    await passTime(1_500);
    await deliver(there, here);
    expect(here.tab.state).toMatchObject({ kind: 'conflict', gaps: { missing: [], different: [], other: true } });
    expect(here.tab.data.supplier?.bankCode).toBe('0100');
  });

  it('is not loaded over an invoice marked as paid here', async () => {
    const { here, there } = await twoComputers();
    issue(here.tab, 'Odběratel A', 'row-a');
    await passTime(1_500);
    await deliver(here, there);
    here.tab.change({ type: 'invoice/setPaid', id: '2026-09-001', paidAt: '2026-09-02' });
    there.tab.change({ type: 'invoice/setSent', id: '2026-09-001', sentAt: '2026-09-02' });
    await passTime(1_500);
    await deliver(there, here);
    expect(here.tab.state).toMatchObject({ kind: 'conflict', gaps: { different: ['2026-09-001'], other: false } });
    expect(here.tab.data.invoices.map((invoice) => invoice.paid)).toEqual([true]);
  });

  it('is not loaded when it lacks a customer saved here whose invoice is deleted', async () => {
    const { here, there } = await twoComputers();
    issue(here.tab, 'Odběratel A', 'row-a');
    here.tab.change({ type: 'invoice/delete', id: '2026-09-001' });
    issue(there.tab, 'Odběratel B', 'row-b');
    await passTime(1_500);
    await deliver(there, here);
    expect(here.tab.state).toMatchObject({ kind: 'conflict', gaps: { missing: [], different: [], other: true } });
    expect(here.tab.data.customers.map((customer) => customer.name)).toEqual(['Odběratel A']);
  });
});

describe('a file written by a computer that had got the last change made here', () => {
  it('is loaded with a later edit of the invoice issued here', async () => {
    const { here, there } = await twoComputers();
    issue(here.tab, 'Odběratel A', 'row-a');
    await passTime(1_500);
    await deliver(here, there);
    const [issued] = there.tab.data.invoices;
    const edited = { ...issued!, note: 'Doplněno jinde' };
    there.tab.change({ type: 'invoice/save', invoice: edited, now: new Date().toISOString(), create: false });
    await passTime(1_500);
    await deliver(there, here);
    expect(here.tab.state.kind).toBe('saved');
    expect(here.tab.data.invoices.map((invoice) => invoice.note)).toEqual(['Doplněno jinde']);
  });

  it('is loaded with another change of the bank account changed here', async () => {
    const { here, there } = await twoComputers();
    here.tab.change(bankCode('0100'));
    await passTime(1_500);
    await deliver(here, there);
    there.tab.change(bankCode('2010'));
    await passTime(1_500);
    await deliver(there, here);
    expect(here.tab.state.kind).toBe('saved');
    expect(here.tab.data.supplier?.bankCode).toBe('2010');
  });

  it('is loaded also when it takes the change back, once the file has shown the change', async () => {
    const { here, there } = await twoComputers();
    here.tab.change(bankCode('0100'));
    await passTime(1_500);
    await deliver(here, there);
    issue(there.tab, 'Odběratel B', 'row-b');
    await passTime(1_500);
    await deliver(there, here);
    there.tab.change(bankCode('0800'));
    await passTime(1_500);
    await deliver(there, here);
    expect(here.tab.state.kind).toBe('saved');
    expect(here.tab.data.supplier?.bankCode).toBe('0800');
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
    const newer = text(withInvoices('001', '002'));
    const release = tab.sync.holdLoad();
    file.content = newer;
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
    file.content = text(withInvoices('001', '002'));
    await tab.sync.retry();
    expect(tab.state.kind).toBe('waiting');
    expect(numbersOf(tab.data)).toEqual(['001']);
  });

  it('holds back a load in another tab too', async () => {
    const { browser, file, tab } = await linkedTab();
    const other = await new FakeTab(browser, 'other').open();
    const release = tab.sync.holdLoad();
    file.content = text(withInvoices('001', '002'));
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
      const other = await new FakeTab(browser, 'other').open();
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
    const other = await new FakeTab(browser, 'other').open();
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
    await browser.records.writeLink({ ...link, own: [] });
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
