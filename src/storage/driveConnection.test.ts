import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DriveComputer } from '../test/driveComputer';
import { FakeDrive } from '../test/fakeDrive';
import { passTime } from '../test/fakeLinkedFile';
import { fixtureInvoice, fixtureProfile } from '../test/invoiceFixture';
import { emptyAppData, type AppData } from './appData';
import type { AppAction } from './appReducer';
import { backupText } from './backupFile';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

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
const numbersIn = (content: string | undefined) =>
  (JSON.parse(content ?? '{"invoices":[]}') as AppData).invoices.map((invoice) => invoice.number);
const numbersOf = ({ tab }: DriveComputer) => tab.data.invoices.map((invoice) => invoice.number);
const safe = () => true;

/** A browser with invoice 001 on the Drive of `jana`. */
async function connected() {
  const drive = new FakeDrive();
  const here = await DriveComputer.open(drive, withInvoices('001'));
  await here.connect();
  return { drive, here };
}

/** The access of that browser is over. */
async function expired() {
  const made = await connected();
  await passTime(HOUR);
  await made.here.tab.sync.retry();
  return made;
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-09-02T08:00:00.000Z') });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('connecting Google Drive', () => {
  it('sends nothing to Google before the click', async () => {
    const drive = new FakeDrive();
    const here = await DriveComputer.open(drive, withInvoices('001'));
    here.tab.change(saveInvoice('002'));
    await here.connection.look(safe, '');
    await passTime(HOUR);
    expect(drive.requests).toEqual([]);
  });

  it('saves the data there', async () => {
    const { drive, here } = await connected();
    expect(drive.files.map((file) => numbersIn(file.content))).toEqual([['001']]);
    expect(here.said).toEqual(['connected']);
    expect(here.tab.sync.getState()).toMatchObject({ place: 'drive', email: 'jana@example.test' });
  });

  it('on a computer without any data loads what is there', async () => {
    const { drive } = await connected();
    const there = await DriveComputer.open(drive);
    await there.connect();
    expect(numbersOf(there)).toEqual(['001']);
    expect(drive.files).toHaveLength(1);
  });

  it('asks when both sides have invoices of their own', async () => {
    const { drive } = await connected();
    const there = await DriveComputer.open(drive, withInvoices('009'));
    await there.connect();
    expect(there.tab.state.kind).toBe('conflict');
    expect(there.said).toEqual(['unsettled']);
    expect(drive.files.map((file) => numbersIn(file.content))).toEqual([['001']]);
  });

  it('does not leave the page while a form with changes is open', async () => {
    const here = await DriveComputer.open(new FakeDrive());
    here.tab.sync.holdLoad();
    expect(await here.connection.connect('')).toBe('held');
    expect(here.left).toEqual([]);
  });

  it('does not leave the page while the browser is offline', async () => {
    const here = await DriveComputer.open(new FakeDrive());
    here.online = false;
    expect(await here.connection.connect('')).toBe('offline');
    expect(here.left).toEqual([]);
  });

  it('given up at Google changes nothing', async () => {
    const drive = new FakeDrive();
    const here = await DriveComputer.open(drive, withInvoices('001'));
    await here.connection.connect('');
    await here.comeBack({ error: 'access_denied' });
    expect(here.said).toEqual(['cancelled']);
    expect(here.tab.state).toEqual({ kind: 'off' });
    expect(drive.requests).toEqual([]);
  });

  it('that failed after the sign-in goes on without another one', async () => {
    const drive = new FakeDrive();
    drive.onRequest = (kind) => (kind === 'list' ? new Response('', { status: 503 }) : null);
    const here = await DriveComputer.open(drive, withInvoices('001'));
    await here.connect();
    expect(here.said).toEqual(['failed']);
    drive.onRequest = null;
    expect(await here.connection.connect('')).toBe('connected');
    expect(here.left).toHaveLength(1);
  });

  it('makes one file when the reply about it is lost', async () => {
    const drive = new FakeDrive();
    drive.onRequest = (kind) => (kind === 'create' ? 'replyLost' : null);
    const here = await DriveComputer.open(drive, withInvoices('001'));
    await here.connect();
    expect(drive.files.map((file) => numbersIn(file.content))).toEqual([['001']]);
  });

  it('never takes a file of another person', async () => {
    const { drive } = await connected();
    const petr = await DriveComputer.open(drive, withInvoices('101'));
    await petr.connect('petr');
    expect(drive.files.map((file) => [file.owner, numbersIn(file.content)])).toEqual([
      ['jana', ['001']],
      ['petr', ['101']],
    ]);
  });
});

describe('two browsers connected in the same moment', () => {
  it('settle on the older file, and none is deleted', async () => {
    const drive = new FakeDrive();
    const [here, there] = [await DriveComputer.open(drive, withInvoices('001')), await DriveComputer.open(drive)];
    // Neither sees the file of the other yet.
    drive.onRequest = (kind) => (kind === 'list' ? Response.json({ files: [] }) : null);
    await here.connect();
    await there.connect();
    drive.onRequest = null;
    there.tab.change(saveInvoice('009'));
    await passTime(2_000);
    expect(drive.files.map((file) => numbersIn(file.content))).toEqual([['001'], ['009']]);

    await there.visit();
    expect(there.tab.state).toMatchObject({ kind: 'conflict' });
    await there.tab.sync.resolve('file');
    there.tab.change(saveInvoice('002'));
    await passTime(2_000);
    await here.visit();
    expect(numbersOf(here)).toEqual(['002', '001']);
    expect(drive.files.map((file) => numbersIn(file.content))).toEqual([['002', '001'], ['009']]);
  });
});

describe('the access to Google Drive after an hour', () => {
  it('is over: a change stays here, and nothing is sent', async () => {
    const { drive, here } = await expired();
    const before = drive.requests.length;
    here.tab.change(saveInvoice('002'));
    await passTime(2_000);
    expect(here.tab.state).toMatchObject({ kind: 'permission', permission: 'prompt' });
    expect(drive.requests).toHaveLength(before);
    expect(numbersOf(here)).toEqual(['002', '001']);
  });

  it('is renewed without the user, and the change made meanwhile is saved', async () => {
    const { drive, here } = await expired();
    here.tab.change(saveInvoice('002'));
    await here.connection.look(safe, '#faktury');
    expect(new URL(here.left.at(-1)!).searchParams.get('prompt')).toBe('none');
    await here.letIn('jana');
    expect(numbersIn(drive.files[0]?.content)).toEqual(['002', '001']);
    expect(here.said).toEqual(['connected']);
  });

  it('is not renewed while leaving the page could lose something', async () => {
    const { here } = await expired();
    await here.connection.look(() => false, '');
    expect(here.left).toHaveLength(1);
    expect(here.connection.getState().needsUser).toBe(false);
  });

  it('is not renewed when a form is opened during the check of Google', async () => {
    const { drive, here } = await expired();
    let open = false;
    drive.onRequest = (kind) => {
      open ||= kind === 'google';
      return null;
    };
    await here.connection.look(() => !open, '');
    expect(here.left).toHaveLength(1);
  });

  it('is not renewed while Google does not answer, and that counts as no attempt', async () => {
    const { drive, here } = await expired();
    drive.onRequest = (kind) => (kind === 'google' ? 'offline' : null);
    await here.connection.look(safe, '');
    expect(here.left).toHaveLength(1);
    drive.onRequest = null;
    await here.connection.look(safe, '');
    expect(here.left).toHaveLength(2);
  });

  it('refused by Google waits for the user, without another attempt', async () => {
    const { here } = await expired();
    await here.connection.look(safe, '');
    await here.comeBack({ error: 'interaction_required' });
    await here.connection.look(safe, '');
    await passTime(HOUR);
    await here.connection.look(safe, '');
    expect(here.connection.getState().needsUser).toBe(true);
    expect(here.left).toHaveLength(2);
    expect(here.said).toEqual(['connected']);
  });

  it('that did not come back from Google waits for the user, also days later', async () => {
    const { here } = await expired();
    await here.connection.look(safe, '');
    await passTime(MINUTE);
    await here.visit();
    await here.connection.look(safe, '');
    await passTime(72 * HOUR);
    await here.connection.look(safe, '');
    expect(here.connection.getState().needsUser).toBe(true);
    expect(here.left).toHaveLength(2);
  });

  it('is renewed automatically again after the user signed in', async () => {
    const { here } = await expired();
    await here.connection.look(safe, '');
    await here.comeBack({ error: 'interaction_required' });
    await here.connect();
    await passTime(HOUR);
    await here.connection.look(safe, '');
    expect(new URL(here.left.at(-1)!).searchParams.get('prompt')).toBe('none');
  });
});

describe('an access of another account', () => {
  async function other() {
    const made = await expired();
    await made.here.connection.connect('');
    const before = made.drive.requests.length;
    await made.here.letIn('petr');
    return { ...made, before };
  }

  it('is not used until the user agrees, also after a reload', async () => {
    const { drive, here, before } = await other();
    here.tab.change(saveInvoice('002'));
    await passTime(2_000);
    await here.visit();
    await here.connection.look(safe, '');
    expect(drive.requests.slice(before).map(({ kind }) => kind)).toEqual(['about']);
    expect(here.connection.getState().other).toEqual({ signedIn: 'petr@example.test', linked: 'jana@example.test' });
  });

  it('gets a file of its own once the user agrees', async () => {
    const { drive, here } = await other();
    await here.connection.takeOtherAccount('');
    expect(drive.files.map((file) => file.owner)).toEqual(['jana', 'petr']);
    expect(here.tab.sync.getState()).toMatchObject({ link: { kind: 'saved' }, email: 'petr@example.test' });
  });

  it('is given up when the user signs in again', async () => {
    const { here } = await other();
    await here.connection.connect('');
    await here.letIn('jana');
    expect(here.connection.getState().other).toBeNull();
    expect(here.tab.state.kind).toBe('saved');
  });
});

describe('an access Google no longer takes', () => {
  it('is removed, and the change is saved after the next sign-in', async () => {
    const { drive, here } = await connected();
    drive.revokeAll();
    here.tab.change(saveInvoice('002'));
    await passTime(2_000);
    expect(here.access.read()).toBeNull();
    expect(numbersOf(here)).toEqual(['002', '001']);
    await here.connection.connect('');
    await here.letIn('jana');
    expect(numbersIn(drive.files[0]?.content)).toEqual(['002', '001']);
  });
});

describe('the access', () => {
  it('gets into no backup, no file on the Drive and no download', async () => {
    const { drive, here } = await connected();
    const there = await DriveComputer.open(drive, withInvoices('009'));
    await there.connect();
    await there.tab.sync.resolve('browser');
    const texts = [backupText(here.tab.data), backupText(there.tab.data)];
    texts.push(...drive.files.map((file) => file.content), ...there.tab.downloads.map((download) => download.text));
    expect(texts).toHaveLength(4);
    expect(texts.join()).not.toContain('secret-access');
  });

  it('is removed on disconnecting, which leaves the data and the other browser alone', async () => {
    const { drive, here } = await connected();
    const there = await DriveComputer.open(drive);
    await there.connect();
    await here.connection.disconnect();
    expect(JSON.stringify(Array.from({ length: here.storage.length }, (_, i) => here.storage.key(i)))).not.toContain(
      'invoo.drive.access',
    );
    expect(here.tab.sync.getState()).toMatchObject({ link: { kind: 'off' }, place: null, email: null });
    expect(numbersOf(here)).toEqual(['001']);
    there.tab.change(saveInvoice('002'));
    await passTime(2_000);
    expect(numbersIn(drive.files[0]?.content)).toEqual(['002', '001']);
  });
});
