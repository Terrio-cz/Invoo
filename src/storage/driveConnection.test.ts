import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_URL, DriveComputer } from '../test/driveComputer';
import { FakeDrive, refusal } from '../test/fakeDrive';
import { FakeFileHandle, passTime } from '../test/fakeLinkedFile';
import { fixtureInvoice, fixtureProfile } from '../test/invoiceFixture';
import { emptyAppData, type AppData } from './appData';
import type { AppAction } from './appReducer';
import { DRIVE_RENEWAL_KEY } from './automaticSignIn';
import { backupText } from './backupFile';
import { DRIVE_ACCESS_KEY } from './driveAccess';
import { beginSignIn, DRIVE_SCOPE, readPendingSignIn, takeReturn } from './driveSignIn';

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

/** The browser refuses to forget the link (`unlink`), or to note a new one (`link`); the rest it does. */
function refuse(what: 'unlink' | 'link', { browser }: DriveComputer): void {
  const { records } = browser;
  const write = records.writeLink.bind(records);
  records.writeLink = (record) =>
    (record === null) === (what === 'unlink') ? Promise.reject(new Error('refused')) : write(record);
}

/** What another tab does first when the user disconnects there; its unlink is refused, or the tab is closed before it. */
function disconnectElsewhere({ access, automatic }: DriveComputer): void {
  access.clear();
  automatic.forget();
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
    // The page speaks once the question is there, so that it can say that an answer is needed.
    expect(there.saidWhile).toEqual(['conflict']);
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

  it('let in without the access to files keeps nothing, and the next click goes to Google again', async () => {
    const drive = new FakeDrive();
    const here = await DriveComputer.open(drive, withInvoices('001'));
    await here.connection.connect('');
    const withoutFiles = { access_token: drive.issue('jana'), expires_in: '3599', scope: 'openid' };
    await here.comeBack(withoutFiles);
    expect(here.said).toEqual(['cancelled']);
    expect(drive.requests).toEqual([]);
    expect(await here.connection.connect('')).toBe('left');
    expect(here.left).toHaveLength(2);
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

  it('that the browser cannot keep is not fetched again and again: the button comes', async () => {
    const { here } = await expired();
    // Room for the note of the attempt, none for the access.
    here.storage.failingKeys.add(DRIVE_ACCESS_KEY);
    const before = here.left.length;
    for (let minute = 0; minute < 60; minute += 1) {
      await here.connection.look(safe, '');
      if (here.connection.getState().phase === 'renewing') await here.letIn('jana');
      await passTime(MINUTE);
    }
    expect(here.left.length - before).toBe(1);
    expect(here.connection.getState().needsUser).toBe(true);
    expect(here.said).toEqual(['connected']);
  });

  it('that came back just before a disconnection in another tab is not kept', async () => {
    const { drive, here } = await expired();
    await here.connection.look(safe, '');
    const state = new URL(here.left.at(-1)!).searchParams.get('state') ?? '';
    const answer = { state, access_token: drive.issue('jana'), expires_in: '3599', scope: DRIVE_SCOPE };
    const page = {
      location: { hash: `#${new URLSearchParams(answer)}`, pathname: '/Invoo/', search: '' },
      history: { replaceState: () => {} },
    };
    // The new page has read the answer; before it goes on, the other tab disconnects.
    const returned = takeReturn(page, here.storage, Date.now());
    expect(await here.connection.disconnect()).toBe(true);
    await here.visit(returned);
    expect(here.storage.getItem(DRIVE_ACCESS_KEY)).toBeNull();
    expect(here.tab.state.kind).toBe('off');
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

  it('is renewed automatically again after a sign-in whose owner Google told only at the second try', async () => {
    const { drive, here } = await expired();
    await here.connection.look(safe, '');
    await here.comeBack({ error: 'interaction_required' });
    await here.connection.connect('');
    drive.onRequest = (kind) => (kind === 'about' ? new Response('', { status: 503 }) : null);
    await here.letIn('jana');
    expect(here.said.at(-1)).toBe('failed');
    drive.onRequest = null;
    await passTime(30_000);
    expect(here.tab.state.kind).toBe('saved');
    await passTime(HOUR);
    await here.connection.look(safe, '');
    expect(new URL(here.left.at(-1)!).searchParams.get('prompt')).toBe('none');
  });

  it('that Google takes back at once is asked for once in ten minutes at most', async () => {
    const { drive, here } = await expired();
    // Google says who it is, and refuses the access at the files.
    drive.onRequest = (kind) => (kind === 'about' || kind === 'google' ? null : refusal(401, 'authError'));
    const before = here.left.length;
    const redirects: number[] = [];
    for (let minute = 0; minute < 30; minute += 1) {
      await here.connection.look(safe, '');
      if (here.connection.getState().phase === 'renewing') {
        redirects.push(minute);
        await here.letIn('jana');
      }
      await passTime(MINUTE);
    }
    expect(here.left.length - before).toBe(redirects.length);
    expect(redirects.length).toBeLessThanOrEqual(3);
    for (const [index, minute] of redirects.entries()) {
      expect(minute - (redirects[index - 1] ?? -10)).toBeGreaterThanOrEqual(10);
    }
  });

  it('that the browser cannot keep after a click is said so, and the page does not leave again by itself', async () => {
    const { here } = await expired();
    here.storage.failingKeys.add(DRIVE_ACCESS_KEY);
    await here.connection.connect('');
    await here.letIn('jana');
    expect(here.said.at(-1)).toBe('notStored');
    const before = here.left.length;
    await here.connection.look(safe, '');
    await passTime(MINUTE);
    await here.connection.look(safe, '');
    expect(here.left).toHaveLength(before);
    expect(here.connection.getState().needsUser).toBe(true);
  });
});

describe('an access renewed without the user whose owner Google does not tell', () => {
  /** The browser is back from Google, which then says nothing about the account. */
  async function unknown() {
    const made = await expired();
    made.here.tab.change(saveInvoice('002'));
    await made.here.connection.look(safe, '');
    made.drive.onRequest = (kind) => (kind === 'about' ? new Response('', { status: 503 }) : null);
    await made.here.letIn('jana');
    return made;
  }

  it('is asked about again by itself', async () => {
    const { drive, here } = await unknown();
    expect(here.tab.state.kind).toBe('permission');
    drive.onRequest = null;
    await passTime(30_000);
    expect(here.tab.state.kind).toBe('saved');
    expect(numbersIn(drive.files[0]?.content)).toEqual(['002', '001']);
  });

  it('is asked about ever less often, and the page never says that it is connecting', async () => {
    const { drive, here } = await unknown();
    const phases = new Set<string>();
    here.connection.subscribe(() => phases.add(here.connection.getState().phase));
    const before = drive.requests.length;
    await passTime(30 * MINUTE);
    // After 30 s, 1, 2 and then every 5 minutes.
    expect(drive.requests.slice(before).map(({ kind }) => kind)).toEqual(Array(8).fill('about'));
    expect([...phases].filter((phase) => phase !== 'idle')).toEqual([]);
    drive.onRequest = null;
    await passTime(5 * MINUTE);
    expect(here.tab.state.kind).toBe('saved');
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

  it('whose file could not be opened is not renewed by itself: the link is still with the first account', async () => {
    const { here } = await other();
    here.online = false;
    expect(await here.connection.takeOtherAccount('')).toBe('offline');
    here.online = true;
    expect(here.tab.sync.getState().email).toBe('jana@example.test');
    await passTime(HOUR);
    const before = here.left.length;
    await here.connection.look(safe, '');
    expect(here.left).toHaveLength(before);
    expect(here.connection.getState().needsUser).toBe(true);
  });

  it('whose link the browser refused to note is not renewed by itself: the link is still with the first account', async () => {
    const { here } = await other();
    refuse('link', here);
    await here.connection.takeOtherAccount('');
    expect(here.tab.sync.getState().email).toBe('jana@example.test');
    await passTime(HOUR);
    const before = here.left.length;
    await here.connection.look(safe, '');
    expect(here.left).toHaveLength(before);
    expect(here.connection.getState().needsUser).toBe(true);
  });

  it('is renewed without the user from then on', async () => {
    const { here } = await other();
    await here.connection.takeOtherAccount('');
    await passTime(HOUR);
    await here.connection.look(safe, '');
    const url = new URL(here.left.at(-1)!);
    expect(url.searchParams.get('prompt')).toBe('none');
    expect(url.searchParams.get('login_hint')).toBe('petr@example.test');
  });

  describe('that ended before the user agreed', () => {
    async function late() {
      const made = await other();
      await passTime(HOUR);
      await made.here.connection.takeOtherAccount('');
      return made;
    }

    it('is asked for again, and then used without another question', async () => {
      const { drive, here } = await late();
      expect(new URL(here.left.at(-1)!).searchParams.get('login_hint')).toBe('petr@example.test');
      await here.letIn('petr');
      expect(here.tab.sync.getState()).toMatchObject({ link: { kind: 'saved' }, email: 'petr@example.test' });
      expect(drive.files.map((file) => file.owner)).toEqual(['jana', 'petr']);
    });

    it('is not renewed by itself when its file could not be opened after the sign-in', async () => {
      const { drive, here } = await late();
      // Google says who it is, and then the connection breaks.
      drive.onRequest = (kind) => (kind === 'about' ? null : 'offline');
      await here.letIn('petr');
      drive.onRequest = null;
      expect(here.said.at(-1)).toBe('failed');
      expect(here.tab.sync.getState().email).toBe('jana@example.test');
      expect(JSON.parse(here.storage.getItem(DRIVE_RENEWAL_KEY) ?? '{}')).toMatchObject({ off: true });
    });

    it('is not renewed for the first account when Google did not say who signed in', async () => {
      const { drive, here } = await late();
      // Google lets the user in, and then nothing gets through for the hour the access lasts.
      drive.onRequest = () => 'offline';
      await here.letIn('petr');
      expect(here.tab.sync.getState().email).toBe('jana@example.test');
      await passTime(HOUR);
      drive.onRequest = null;
      const before = here.left.length;
      await here.connection.look(safe, '');
      expect(here.left).toHaveLength(before);
      expect(here.connection.getState().needsUser).toBe(true);
    });

    it('does not make up for a third account', async () => {
      const { drive, here } = await late();
      await here.letIn('eva');
      expect(here.connection.getState().other?.signedIn).toBe('eva@example.test');
      expect(drive.files.map((file) => file.owner)).toEqual(['jana']);
    });
  });

  it('is given up when the user signs in again', async () => {
    const { here } = await other();
    await here.connection.connect('');
    await here.letIn('jana');
    expect(here.connection.getState().other).toBeNull();
    expect(here.tab.state.kind).toBe('saved');
  });
});

describe('disconnecting while a request to Google is under way', () => {
  it('ends the request and forgets the link at once, saying what it does meanwhile', async () => {
    const { drive, here } = await connected();
    const phases: string[] = [];
    here.connection.subscribe(() => phases.push(here.connection.getState().phase));
    // A large upload on a slow connection.
    drive.onRequest = () => new Promise(() => {});
    void here.tab.sync.retry();
    await passTime(0);
    const done = here.connection.disconnect();
    await passTime(1_000);
    expect(here.browser.records.link).toBeNull();
    expect(await done).toBe(true);
    expect(phases).toEqual(['disconnecting', 'idle']);
    expect(here.tab.sync.getState()).toMatchObject({ link: { kind: 'off' }, place: null });
  });
});

describe('disconnecting that the browser refuses', () => {
  /** The browser keeps the link, and takes no note of anything either. */
  async function refused() {
    const made = await connected();
    made.here.browser.records.refused = true;
    made.here.storage.failWrites = true;
    const done = await made.here.connection.disconnect();
    made.here.browser.records.refused = false;
    made.here.storage.failWrites = false;
    return { ...made, done };
  }

  it('is reported, and nothing is sent to Google or signs in by itself, on a later visit either', async () => {
    const { drive, here, done } = await refused();
    expect(done).toBe(false);
    const [before, left] = [drive.requests.length, here.left.length];
    await here.visit();
    await here.connection.look(safe, '');
    await passTime(HOUR);
    await here.connection.look(safe, '');
    expect(drive.requests).toHaveLength(before);
    expect(here.left).toHaveLength(left);
    expect(here.connection.getState().needsUser).toBe(true);
  });

  it('is finished by the next click on it', async () => {
    const { here } = await refused();
    expect(await here.connection.disconnect()).toBe(true);
    expect(here.browser.records.link).toBeNull();
  });
});

describe('disconnecting in another tab that did not get to forget the link', () => {
  it('while Google says who signed in here leaves nothing that signs in by itself', async () => {
    const { drive, here } = await expired();
    await here.connection.connect('');
    refuse('unlink', here);
    drive.onRequest = (kind) => {
      if (kind === 'about') disconnectElsewhere(here);
      return null;
    };
    await here.letIn('jana');
    drive.onRequest = null;
    expect(here.browser.records.link).not.toBeNull();
    const before = here.left.length;
    await passTime(MINUTE);
    await here.connection.look(safe, '');
    expect(here.left).toHaveLength(before);
    expect(here.connection.getState().needsUser).toBe(true);
  });

  it('while the file is looked at for the first time leaves nothing that signs in by itself', async () => {
    const drive = new FakeDrive();
    const here = await DriveComputer.open(drive, withInvoices('001'));
    await here.connection.connect('');
    refuse('unlink', here);
    let looks = 0;
    drive.onRequest = (kind) => {
      if (kind === 'state' && (looks += 1) === 1) disconnectElsewhere(here);
      return null;
    };
    await here.letIn('jana');
    drive.onRequest = null;
    expect(looks).toBeGreaterThan(0);
    expect(here.browser.records.link).not.toBeNull();
    const before = here.left.length;
    await passTime(MINUTE);
    await here.connection.look(safe, '');
    expect(here.left).toHaveLength(before);
    expect(here.connection.getState().needsUser).toBe(true);
  });
});

describe('disconnecting with a browser storage that takes no more notes', () => {
  it('forgets the link all the same', async () => {
    const { here } = await connected();
    here.storage.failWrites = true;
    expect(await here.connection.disconnect()).toBe(true);
    expect(here.browser.records.link).toBeNull();
    expect(here.access.read()).toBeNull();
  });
});

describe('disconnecting after a file on the disk was linked instead', () => {
  it('leaves that file linked', async () => {
    const { here } = await connected();
    await here.tab.link(new FakeFileHandle('data.json', ''), 'new');
    expect(await here.connection.disconnect()).toBe(true);
    expect(here.browser.records.link?.name).toBe('data.json');
  });
});

describe('disconnecting while Google is being checked', () => {
  it('stops the renewal', async () => {
    const { drive, here } = await expired();
    let answer: (fault: null) => void = () => {};
    drive.onRequest = (kind) => (kind === 'google' ? new Promise((resolve) => (answer = resolve)) : null);
    const look = here.connection.look(safe, '');
    await passTime(100);
    here.browser.records.refused = true;
    await here.connection.disconnect();
    answer(null);
    await look;
    expect(here.left).toHaveLength(1);
  });
});

describe('disconnecting in another tab while this one is opening the file', () => {
  it.each([
    ['that is on the Drive already', true],
    ['that is yet to be made', false],
  ])('%s does not bring the link back', async (_case, made) => {
    const drive = new FakeDrive();
    if (made) drive.addFile('jana', backupText(withInvoices('009')));
    const here = await DriveComputer.open(drive, withInvoices('001'));
    await here.connection.connect('');
    // The other tab forgets the access while Google lists the files for this one.
    drive.onRequest = (kind) => {
      if (kind === 'list') here.access.clear();
      return null;
    };
    await here.letIn('jana');
    expect(here.browser.records.link).toBeNull();
    expect(here.said).toEqual(['cancelled']);
    expect(here.tab.state).toEqual({ kind: 'off' });
    expect(drive.files).toHaveLength(made ? 1 : 0);
  });
});

describe('a page the browser did not leave for Google', () => {
  it('stops the late answer after ten seconds, and leaves the rest to the user', async () => {
    const { here } = await expired();
    here.silent = true;
    await here.connection.look(safe, '');
    await passTime(9_999);
    expect(here.connection.getState().phase).toBe('renewing');
    expect(here.stops).toBe(0);
    await passTime(1);
    expect(here.stops).toBe(1);
    expect(here.connection.getState()).toMatchObject({ phase: 'idle', needsUser: true });
    // An answer that came through all the same.
    await here.letIn('jana');
    expect(here.access.read()).toBeNull();
  });

  it('after a click waits longer, then says that Google does not answer and offers the button again', async () => {
    const here = await DriveComputer.open(new FakeDrive(), withInvoices('001'));
    here.silent = true;
    await here.connection.connect('');
    await passTime(29_999);
    expect(here.connection.getState().phase).toBe('leaving');
    expect(here.said).toEqual([]);
    await passTime(1);
    expect(here.connection.getState().phase).toBe('idle');
    expect(here.said).toEqual(['failed']);
    expect(here.stops).toBe(1);
    await here.connect();
    expect(here.tab.state.kind).toBe('saved');
  });

  it('is there again when the user comes back from Google, and nothing on it is stopped', async () => {
    const here = await DriveComputer.open(new FakeDrive(), withInvoices('001'));
    await here.connection.connect('');
    here.goBack();
    expect(here.connection.getState().phase).toBe('idle');
    expect(here.said).toEqual(['cancelled']);
    expect(here.stops).toBe(0);
  });

  it('says nothing when the browser shows it again after the sign-in went through', async () => {
    const here = await DriveComputer.open(new FakeDrive(), withInvoices('001'));
    await here.connect();
    expect(here.said).toEqual(['connected']);
    here.showPageBefore();
    await passTime(1_000);
    expect(here.said).toEqual(['connected']);
    expect(here.tab.state.kind).toBe('saved');
  });

  it('does not spoil a sign-in begun in another tab meanwhile', async () => {
    const { here } = await expired();
    here.silent = true;
    await here.connection.look(safe, '');
    beginSignIn(
      { storage: here.storage, clientId: 'client', appUrl: APP_URL, newState: () => 'another', now: () => Date.now() },
      { mode: 'click', returnTo: '', email: null },
    );
    await passTime(10_000);
    expect(readPendingSignIn(here.storage)?.state).toBe('another');
  });
});

describe('a sign-in this browser knows nothing about', () => {
  it('connects nothing, and is told', async () => {
    const drive = new FakeDrive();
    const here = await DriveComputer.open(drive, withInvoices('001'));
    await here.visit({ kind: 'foreign' });
    expect(here.said).toEqual(['unknown']);
    expect(drive.requests).toEqual([]);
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
