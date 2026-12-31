import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DriveComputer } from '../test/driveComputer';
import { FakeDrive, refusal, type DriveFault, type DriveRequestKind } from '../test/fakeDrive';
import { FakeTab, passTime } from '../test/fakeLinkedFile';
import { fixtureImported, fixtureInvoice, fixtureProfile } from '../test/invoiceFixture';
import { CURRENT_VERSION, emptyAppData, type AppData } from './appData';
import { DATA_KEY } from './appDataStorage';
import type { AppAction } from './appReducer';
import { SYNC_MARKER_KEY } from './syncMarker';

const withInvoices = (...numbers: string[]): AppData => ({
  ...emptyAppData(),
  supplier: fixtureProfile(),
  invoices: numbers.map((number) => fixtureInvoice({ id: number, number })),
});
const saveInvoice = (number: string): AppAction => ({
  type: 'invoice/save',
  invoice: fixtureInvoice({ id: number, number }),
  now: new Date().toISOString(),
  create: true,
});
const numbersIn = (content: string) => (JSON.parse(content) as AppData).invoices.map((invoice) => invoice.number);
const numbersOf = ({ tab }: DriveComputer) => tab.data.invoices.map((invoice) => invoice.number);

/** Browsers with invoice 001, connected to one Drive. */
async function connected(count = 1) {
  const drive = new FakeDrive();
  const computers: DriveComputer[] = [];
  for (let i = 0; i < count; i += 1) {
    const computer = await DriveComputer.open(drive, i === 0 ? withInvoices('001') : emptyAppData());
    await computer.connect();
    computers.push(computer);
  }
  const [here, there] = computers;
  return { drive, file: drive.files[0]!, here: here!, there: there! };
}

/** Answers every request of that kind so. */
const always = (kind: DriveRequestKind, fault: () => DriveFault) => (asked: DriveRequestKind) =>
  asked === kind ? fault() : null;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-09-02T08:00:00.000Z') });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a change with Google Drive connected', () => {
  it('reaches the other browser', async () => {
    const { here, there } = await connected(2);
    here.tab.change(saveInvoice('002'));
    await passTime(2_000);
    await there.tab.sync.retry();
    expect(numbersOf(there)).toEqual(['002', '001']);
  });

  it('is saved once a second look ends, though the first one was still under way', async () => {
    const { file, here } = await connected();
    here.tab.change(saveInvoice('002'));
    void here.tab.sync.retry();
    await here.tab.sync.retry();
    expect(here.tab.state.kind).toBe('saved');
    expect(numbersIn(file.content)).toEqual(['002', '001']);
  });

  it('made while newer invoices are being loaded is not dropped by them', async () => {
    const { here, there } = await connected(2);
    here.tab.change(saveInvoice('002'));
    await passTime(2_000);
    const { records } = there.browser;
    const writeReplaced = records.writeReplaced.bind(records);
    records.writeReplaced = async (copy) => {
      records.writeReplaced = writeReplaced;
      await writeReplaced(copy);
      there.tab.change(saveInvoice('009'));
    };
    await there.tab.sync.retry();
    expect(there.tab.state.kind).toBe('conflict');
    expect(numbersOf(there)).toEqual(['009', '001']);
  });

  it('made while offline is saved later without the user', async () => {
    const { file, here } = await connected();
    here.online = false;
    here.tab.change(saveInvoice('002'));
    await passTime(2_000);
    expect(here.tab.state).toMatchObject({ kind: 'problem', problem: 'offline' });
    here.online = true;
    await passTime(30_000);
    expect(here.tab.state.kind).toBe('saved');
    expect(numbersIn(file.content)).toEqual(['002', '001']);
  });

  it('is tried again ever less often while Google is down', async () => {
    const { drive, here } = await connected();
    drive.onRequest = always('state', () => new Response('', { status: 503 }));
    const before = drive.requests.length;
    here.tab.change(saveInvoice('002'));
    // At 1.5 s, then after 30 s, 1, 2, 5 and 5 minutes.
    await passTime(1_500 + 30_000 + 60_000 + 120_000 + 300_000 + 300_000);
    expect(drive.requests.length - before).toBe(6);
  });

  it('larger than Google takes at once is sent in two steps', async () => {
    const { drive, file, here } = await connected();
    const notes = Array.from({ length: 1_400 }, (_, i) =>
      fixtureInvoice({ id: `big-${i}`, number: `big-${i}`, note: 'ž'.repeat(2_000) }),
    );
    here.tab.change({ type: 'backup/restore', data: { ...withInvoices('001'), invoices: notes } });
    await passTime(2_000);
    expect(drive.requests.slice(-2).map(({ kind, method }) => [kind, method])).toEqual([
      ['open', 'PATCH'],
      ['write', 'PUT'],
    ]);
    expect(numbersIn(file.content)).toHaveLength(1_400);
  });
});

describe('invoices imported from another program', () => {
  const importBoth = (): AppAction => ({
    type: 'invoices/import',
    invoices: ['2025-01-001', '2025-01-002'].map((number) => fixtureImported({ number })),
    now: new Date().toISOString(),
  });

  it('are saved to Google Drive like any other change, and reach the other browser', async () => {
    const { file, here, there } = await connected(2);
    here.tab.change(importBoth());
    await passTime(2_000);
    expect(here.tab.state.kind).toBe('saved');
    expect(numbersIn(file.content).sort()).toEqual(['001', '2025-01-001', '2025-01-002']);
    await there.tab.sync.retry();
    expect(numbersOf(there).sort()).toEqual(['001', '2025-01-001', '2025-01-002']);
  });

  it('that the browser refused to store are not sent', async () => {
    const { drive, file, here } = await connected();
    const [before, content] = [drive.writes.length, file.content];
    here.storage.failingKeys.add(DATA_KEY);
    expect(here.tab.dispatch(importBoth())).toBe('rejected');
    here.tab.sync.localChanged();
    await passTime(2_000);
    expect(drive.writes).toHaveLength(before);
    expect(file.content).toBe(content);
    expect(numbersOf(here)).toEqual(['001']);
  });
});

describe('an address for a large upload that is not one of Google Drive', () => {
  it('gets nothing: the data goes to the usual one', async () => {
    const { drive, file, here } = await connected();
    const elsewhere = { headers: { Location: 'https://evil.example/upload/drive/v3/files/' } };
    drive.onRequest = always('open', () => new Response('', elsewhere));
    const note = 'ž'.repeat(2_000);
    const invoices = Array.from({ length: 1_400 }, (_, i) => fixtureInvoice({ id: `${i}`, number: `${i}`, note }));
    here.tab.change({ type: 'backup/restore', data: { ...withInvoices(), invoices } });
    await passTime(2_000);
    expect(numbersIn(file.content)).toHaveLength(1_400);
    expect(drive.requests.filter(({ url }) => !url.startsWith('https://www.googleapis.com/'))).toEqual([]);
  });
});

describe('the state of Google Drive', () => {
  it.each<[string, DriveRequestKind, () => DriveFault, object]>([
    ['is full', 'write', () => refusal(403, 'storageQuotaExceeded'), { kind: 'problem', problem: 'full' }],
    ['is asked too often', 'write', () => refusal(403, 'userRateLimitExceeded'), { kind: 'problem', problem: 'write' }],
    [
      'is asked too often (429)',
      'state',
      () => refusal(429, 'rateLimitExceeded'),
      { kind: 'problem', problem: 'write' },
    ],
    ['is down', 'state', () => new Response('<html>', { status: 502 }), { kind: 'problem', problem: 'write' }],
    ['answers nonsense', 'state', () => new Response('[1'), { kind: 'problem', problem: 'write' }],
    ['refuses the access', 'write', () => refusal(401, 'authError'), { kind: 'permission' }],
  ])('when it %s keeps the change here', async (_case, kind, fault, state) => {
    const { drive, file, here } = await connected();
    drive.onRequest = always(kind, fault);
    here.tab.change(saveInvoice('002'));
    await passTime(2_000);
    expect(here.tab.state).toMatchObject(state);
    expect(numbersOf(here)).toEqual(['002', '001']);
    expect(numbersIn(file.content)).toEqual(['001']);
  });
});

describe('the file on Google Drive', () => {
  it.each<[string, (made: Awaited<ReturnType<typeof connected>>) => void, string]>([
    ['in the trash', ({ file }) => (file.trashed = true), 'missing'],
    ['deleted for good', ({ drive }) => drive.files.splice(0), 'missing'],
    ['too large', ({ file }) => (file.size = 10 * 1024 * 1024 + 1), 'tooLarge'],
    ['damaged', ({ file }) => (file.content = '{"version":'), 'invalid'],
    [
      'of a newer Invoo',
      ({ file }) => (file.content = JSON.stringify({ ...withInvoices('009'), version: CURRENT_VERSION + 1 })),
      'newer',
    ],
  ])('%s is neither loaded nor written', async (_case, change, problem) => {
    const made = await connected();
    change(made);
    made.file.revision += 1;
    const before = made.drive.writes.length;
    made.here.tab.change(saveInvoice('002'));
    await passTime(2_000);
    expect(made.here.tab.state).toMatchObject({ kind: 'problem', problem });
    expect(numbersOf(made.here)).toEqual(['002', '001']);
    expect(made.drive.writes).toHaveLength(before);
  });

  it('claiming to be small is not read past the size limit', async () => {
    const { drive, here } = await connected();
    drive.files[0]!.revision += 1;
    drive.onRequest = always('content', () => new Response(new Uint8Array(10 * 1024 * 1024 + 1)));
    await here.tab.sync.retry();
    expect(here.tab.state).toMatchObject({ kind: 'problem', problem: 'tooLarge' });
  });

  it('is read again when only its checksum has changed', async () => {
    const { file, here, there } = await connected(2);
    here.tab.change(saveInvoice('002'));
    await passTime(2_000);
    file.revision -= 1;
    await there.tab.sync.retry();
    expect(numbersOf(there)).toEqual(['002', '001']);
  });

  it('is found again after it was renamed or moved, by what only Invoo sees', async () => {
    const { drive, file } = await connected();
    file.name = 'Faktury 2026';
    const there = await DriveComputer.open(drive);
    await there.connect();
    expect(numbersOf(there)).toEqual(['001']);
  });

  it('deleted by the user is made again only after a click', async () => {
    const { drive, file, here } = await connected();
    file.trashed = true;
    await here.tab.sync.retry();
    await passTime(600_000);
    expect(drive.files).toHaveLength(1);
    await here.connection.saveAgain('');
    expect(here.tab.state.kind).toBe('saved');
    expect(numbersIn(drive.files[1]!.content)).toEqual(['001']);
  });
});

describe('a file changed elsewhere between the check and the write', () => {
  // A look reads the state of the file first; the write checks it once more.
  it.each([
    ['is seen', 1],
    ['is seen by the check right before the write', 2],
  ])('%s, and stays as it is', async (_case, at) => {
    const { drive, file, here } = await connected();
    const theirs = JSON.stringify({ ...withInvoices('009', '001'), sync: { eeeeeeee: 1 } });
    let states = 0;
    drive.onRequest = (kind) => {
      if (kind === 'state') states += 1;
      if (kind !== 'state' || states !== at) return null;
      file.content = theirs;
      file.revision += 1;
      return null;
    };
    here.tab.change(saveInvoice('002'));
    await passTime(2_000);
    expect(file.content).toBe(theirs);
    expect(here.tab.state.kind).toBe('conflict');
    expect(numbersOf(here)).toEqual(['002', '001']);
  });

  it('makes the browser that lost the race ask, with its change still there', async () => {
    const { drive, here, there } = await connected(2);
    drive.onRequest = (kind) => {
      if (kind !== 'write') return null;
      drive.onRequest = null;
      // The whole save of the other browser fits between the check and the write here.
      there.tab.change(saveInvoice('009'));
      there.tab.sync.flush();
      return null;
    };
    here.tab.change(saveInvoice('002'));
    await passTime(1_500);
    await there.tab.sync.retry();
    await here.tab.sync.retry();
    const both = [here, there].map((one) => ({ state: one.tab.state.kind, numbers: numbersOf(one) }));
    expect(both).toContainEqual({ state: 'conflict', numbers: ['009', '001'] });
    expect(both).toContainEqual({ state: 'saved', numbers: ['002', '001'] });
  });
});

describe('a write whose reply was lost', () => {
  async function lost() {
    const made = await connected(2);
    made.drive.onRequest = (kind) => {
      if (kind !== 'write') return null;
      made.drive.onRequest = null;
      return 'replyLost';
    };
    made.here.tab.change(saveInvoice('002'));
    await passTime(1_500);
    return made;
  }

  it('asks nothing after the next change', async () => {
    const { file, here } = await lost();
    expect(numbersIn(file.content)).toEqual(['002', '001']);
    here.tab.change(saveInvoice('003'));
    await passTime(1_500);
    expect(here.tab.state.kind).toBe('saved');
    expect(numbersIn(file.content)).toEqual(['003', '002', '001']);
  });

  // A write that never arrived looks the same once a copy of the profile has written under its number.
  it('is asked about when another browser has gone on from it, and nothing here is replaced', async () => {
    const { here, there } = await lost();
    await there.tab.sync.retry();
    there.tab.change(saveInvoice('009'));
    await passTime(1_500);
    await here.tab.sync.retry();
    expect(here.tab.state.kind).toBe('conflict');
    expect(numbersOf(here)).toEqual(['002', '001']);
  });

  it('asks nothing after the next change on the next visit', async () => {
    const { file, here } = await lost();
    here.tab.dispatch(saveInvoice('003'));
    await here.visit();
    expect(here.tab.state.kind).toBe('saved');
    expect(numbersIn(file.content)).toEqual(['003', '002', '001']);
  });

  it('is not taken for the past of older data the browser put back', async () => {
    const { file, here } = await lost();
    const [data, marker] = [JSON.stringify(withInvoices('001', '005')), here.storage.getItem(SYNC_MARKER_KEY)];
    // A browser that crashed: what was stored right before the write is gone, and with it the note of the write.
    here.storage.setItem(DATA_KEY, data);
    here.storage.setItem(SYNC_MARKER_KEY, marker?.split('+')[0] ?? '');
    await here.visit();
    expect(here.tab.state.kind).toBe('conflict');
    expect(numbersIn(file.content)).toEqual(['002', '001']);
  });

  it('is asked about when another browser has changed the file since', async () => {
    const { file, here, there } = await lost();
    await there.tab.sync.retry();
    there.tab.change(saveInvoice('009'));
    await passTime(1_500);
    here.tab.change(saveInvoice('003'));
    await passTime(1_500);
    expect(here.tab.state.kind).toBe('conflict');
    expect(numbersIn(file.content)).toEqual(['009', '002', '001']);
  });
});

describe('a copy of the browser profile, which writes under the same id', () => {
  const noteOf = ({ tab }: DriveComputer, number: string) =>
    tab.data.invoices.find((invoice) => invoice.number === number)?.note;
  const saveNoted = (number: string, note: string): AppAction => ({
    type: 'invoice/save',
    invoice: fixtureInvoice({ id: number, number, note }),
    now: new Date().toISOString(),
    create: true,
  });
  /** One more browser that takes over what the Drive holds and adds an invoice. */
  async function third(drive: FakeDrive) {
    const other = await DriveComputer.open(drive);
    await other.connect();
    other.tab.change(saveInvoice('009'));
    await passTime(1_500);
    return other;
  }

  it('never replaces the invoice of a write that did not arrive here', async () => {
    const { drive, file, here } = await connected();
    const copy = await here.copy();
    drive.onRequest = always('write', () => refusal(503, 'backendError'));
    here.tab.change(saveNoted('002', 'tady'));
    await passTime(1_500);
    here.tab.close();
    drive.onRequest = null;
    await passTime(20 * 60_000);
    copy.tab.change(saveNoted('002', 'v kopii'));
    await passTime(1_500);
    await third(drive);
    expect(numbersIn(file.content)).toEqual(['009', '002', '001']);

    await here.visit();
    expect(here.tab.state.kind).toBe('conflict');
    expect(noteOf(here, '002')).toBe('tady');
    expect(numbersOf(here)).toEqual(['002', '001']);
  });

  it('never replaces the invoice it wrote over in the same moment', async () => {
    const { drive, file, here } = await connected();
    const copy = await here.copy();
    // Both look at the file before either writes; Google takes both writes, the one of the copy last.
    let writes = 0;
    let arrive = () => {};
    const copyWrites = new Promise<void>((resolve) => (arrive = resolve));
    drive.onRequest = async (kind) => {
      if (kind !== 'write') return null;
      const write = (writes += 1);
      if (write === 1) await copyWrites;
      if (write !== 2) return null;
      const before = file.revision;
      arrive();
      for (let turn = 0; turn < 50 && file.revision === before; turn += 1) await Promise.resolve();
      return null;
    };
    here.tab.change(saveNoted('002', 'tady'));
    copy.tab.change(saveNoted('002', 'v kopii'));
    await passTime(1_500);
    expect([here.tab.state.kind, copy.tab.state.kind]).toEqual(['saved', 'saved']);
    expect(file.content).toContain('v kopii');
    await third(drive);

    await here.tab.sync.retry();
    expect(here.tab.state.kind).toBe('conflict');
    expect(noteOf(here, '002')).toBe('tady');
  });
});

describe('browser data removed right before a write', () => {
  it('leaves no note that later data follows that write', async () => {
    const { drive, here } = await connected();
    const { records } = here.browser;
    const writeLink = records.writeLink.bind(records);
    records.writeLink = (record) => {
      here.storage.removeItem(DATA_KEY);
      return writeLink(record);
    };
    drive.onRequest = always('write', () => 'replyLost');
    here.tab.change(saveInvoice('002'));
    await passTime(1_500);
    expect(here.storage.getItem(SYNC_MARKER_KEY)).not.toContain('+');
  });
});

describe('a browser storage that refuses to note the writes', () => {
  it('leads to no endless traffic', async () => {
    const { drive, here } = await connected();
    here.storage.failingKeys.add(SYNC_MARKER_KEY);
    drive.onRequest = always('write', () => 'replyLost');
    here.tab.change(saveInvoice('002'));
    await passTime(2_000);
    drive.onRequest = null;
    await passTime(30_000);
    const before = drive.requests.length;
    await passTime(24 * 3_600_000);
    expect(here.tab.state.kind).toBe('saved');
    expect(drive.requests).toHaveLength(before);
  });
});

describe('a page of an older Invoo', () => {
  it('that knows only files on the disk leaves the file on Google Drive alone', async () => {
    const { file, here } = await connected();
    const before = file.content;
    const older = await new FakeTab(here.browser).open();
    older.change(saveInvoice('002'));
    await passTime(2_000);
    expect(older.state).toMatchObject({ kind: 'problem', problem: 'write' });
    expect(file.content).toBe(before);
  });
});
