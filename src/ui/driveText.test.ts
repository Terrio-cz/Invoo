import { describe, expect, it } from 'vitest';
import { emptyAppData, type AppData } from '../storage/appData';
import type { DriveConnectionState } from '../storage/driveConnection';
import type { LinkState } from '../storage/linkedFileState';
import { formatCzk } from '../domain/money';
import { fixtureCredit, fixtureInvoice, fixtureProfile } from '../test/invoiceFixture';
import {
  changedOnSide,
  choiceLoss,
  connectText,
  driveDifference,
  driveText,
  invoicesSummary,
  isDriveNoticed,
} from './driveText';

const IDLE: DriveConnectionState = { phase: 'idle', needsUser: false, other: null };
const permission: LinkState = { kind: 'permission', name: 'x', permission: 'prompt' };
const problem = (kind: 'offline' | 'full' | 'write'): LinkState => ({
  kind: 'problem',
  name: 'x',
  problem: kind,
  text: null,
});
const view = { savedAt: null, email: null, online: true };

const withInvoices = (...numbers: string[]): AppData => ({
  ...emptyAppData(),
  invoices: numbers.map((number) => fixtureInvoice({ id: number, number })),
});

describe('driveText', () => {
  it('for saved invoices says when and to which account', () => {
    const link: LinkState = { kind: 'saved', name: 'x', savedAt: null };
    const text = driveText({
      ...view,
      link,
      state: IDLE,
      savedAt: '2026-09-02T08:00:00.000Z',
      email: 'jana@example.test',
    });
    expect(text).toMatch(
      /^Tvoje faktury se samy ukládají na tvůj Google Disk\. Naposledy uloženo .+ v .+\. Účet jana@example\.test\.$/,
    );
  });

  it.each<[string, LinkState, Partial<DriveConnectionState>, boolean, string]>([
    [
      'being offline',
      permission,
      {},
      false,
      'Jsi bez internetu. Faktury jsou uložené tady a na Disk je pošlu, až se připojíš.',
    ],
    ['an access being renewed', permission, {}, true, 'Faktury jsou uložené tady, na Disk je pošlu za chvíli.'],
    [
      'an access only the user can renew',
      permission,
      { needsUser: true },
      true,
      'Google chce, aby ses znovu přihlásil. Faktury zatím ukládám jen tady.',
    ],
    [
      'another account',
      permission,
      { other: { signedIn: 'petr@example.test', linked: 'jana@example.test' } },
      true,
      'Tohle je jiný účet Google (petr@example.test). Faktury máš v účtu jana@example.test.',
    ],
  ])('for %s names what the user has to know', (_case, link, state, online, text) => {
    expect(driveText({ ...view, link, state: { ...IDLE, ...state }, online })).toBe(text);
  });
});

describe('isDriveNoticed', () => {
  it.each<[string, LinkState, Partial<DriveConnectionState>, boolean]>([
    ['being offline', problem('offline'), {}, false],
    ['a full Drive', problem('full'), {}, true],
    ['Google that does not answer', problem('write'), {}, true],
    ['an access that renews itself', permission, {}, false],
    ['an access only the user can renew', permission, { needsUser: true }, true],
    ['a connection under way', problem('full'), { phase: 'finishing' }, false],
  ])('for %s', (_case, link, state, noticed) => {
    expect(isDriveNoticed({ link, state: { ...IDLE, ...state } })).toBe(noticed);
  });
});

describe('the invoices to choose from', () => {
  it('are described by their count and the last one', () => {
    expect(invoicesSummary(withInvoices('2026-09-001'))).toBe('1 faktura, poslední 2026-09-001 z 02. 09. 2026');
    expect(invoicesSummary(emptyAppData())).toBe('žádné faktury');
  });

  it('name as the last one the highest number of the last day, whatever the order they are kept in', () => {
    expect(invoicesSummary(withInvoices('2026-09-002', '2026-09-003', '2026-09-001'))).toBe(
      '3 faktury, poslední 2026-09-003 z 02. 09. 2026',
    );
    expect(invoicesSummary(withInvoices('10', '9'))).toContain('poslední 10 z');
    const earlier = fixtureInvoice({ id: '099', number: '099', issueDate: '2026-09-01' });
    expect(invoicesSummary({ ...withInvoices('001'), invoices: [earlier, ...withInvoices('001').invoices] })).toContain(
      'poslední 001 z 02. 09. 2026',
    );
  });

  // Both cards read "1 faktura, poslední 2026-12-001" otherwise, and nothing tells them apart.
  it('tell an invoice with the same number apart by its customer and total on each side', () => {
    const mine = fixtureInvoice({ id: '2026-12-001', number: '2026-12-001' });
    const theirs = { ...mine, customer: { ...mine.customer, name: 'Jiný odběratel s.r.o.' } };
    const [local, onDrive] = [
      { ...emptyAppData(), invoices: [mine] },
      { ...emptyAppData(), invoices: [theirs] },
    ];
    const total = formatCzk(800_000);
    expect(changedOnSide('browser', local, onDrive)).toBe(
      `Faktura 2026-12-001 je tu pro Odběratel Test a.s. na ${total}.`,
    );
    expect(changedOnSide('file', local, onDrive)).toBe(
      `Faktura 2026-12-001 je tu pro Jiný odběratel s.r.o. na ${total}.`,
    );
    expect(changedOnSide('file', local, local)).toBe('');
    expect(changedOnSide('file', withInvoices('001'), withInvoices('002'))).toBe('');
  });

  it('name the first of several such invoices, and the others by number', () => {
    const noted = (...numbers: string[]) => ({
      ...emptyAppData(),
      invoices: numbers.map((number) => fixtureInvoice({ id: number, number, note: 'jinak' })),
    });
    expect(changedOnSide('browser', noted('001', '002', '003'), withInvoices('001', '002', '003', '004'))).toBe(
      `Faktura 001 je tu pro Odběratel Test a.s. na ${formatCzk(800_000)}. Liší se i 002, 003.`,
    );
  });

  it('tell by the time of saving when the customer and the total are the same', () => {
    const at = (savedAt: string, note: string) => ({
      ...emptyAppData(),
      invoices: [fixtureInvoice({ id: '001', number: '001', note, savedAt })],
    });
    const [local, onDrive] = [at('2026-09-02T08:00:00.000Z', 'tady'), at('2026-09-01T08:00:00.000Z', 'tam')];
    expect(changedOnSide('browser', local, onDrive)).toMatch(/, uložená 02\. 09\. 2026 v \d+:00\.$/);
    expect(changedOnSide('file', local, onDrive)).toMatch(/, uložená 01\. 09\. 2026 v \d+:00\.$/);
  });

  it('say what each choice takes away', () => {
    const [local, onDrive] = [withInvoices('009'), withInvoices('001', '002', '003', '004', '005')];
    expect(choiceLoss('file', local, onDrive)).toBe('Zmizí 1 faktura: 009.');
    expect(choiceLoss('browser', local, onDrive)).toBe('Zmizí 5 faktur: 001, 002, 003 a další 2.');
    expect(choiceLoss('file', withInvoices('001'), onDrive)).toBe('Žádná faktura nezmizí.');
  });

  // The first invoice of a month on a new device: the number is the id, so it is the one on the Drive, with other content.
  it('say that an invoice with the same number and another content is overwritten', () => {
    const other = (...numbers: string[]) => ({
      ...emptyAppData(),
      invoices: numbers.map((number) => fixtureInvoice({ id: number, number, note: 'jinak' })),
    });
    const local = other('2026-12-001');
    const onDrive = withInvoices('2026-12-001');
    expect(choiceLoss('file', local, onDrive)).toBe('Přepíše se faktura 2026-12-001 z tohohle zařízení.');
    expect(choiceLoss('browser', local, onDrive)).toBe('Přepíše se faktura 2026-12-001 z Google Disku.');
    expect(choiceLoss('browser', other('001', '002'), withInvoices('001', '002', '003'))).toBe(
      'Zmizí 1 faktura: 003. Přepíšou se faktury z Google Disku: 001, 002.',
    );
  });

  it('name what else differs', () => {
    const local = { ...withInvoices('001', '002'), supplier: fixtureProfile() };
    const onDrive = { ...emptyAppData(), invoices: [fixtureInvoice({ id: '001', number: '001', note: 'jinak' })] };
    expect(driveDifference(local, onDrive)).toBe('tvoje údaje');
    expect(driveDifference(withInvoices('001'), withInvoices('002'))).toBe('');
  });
});

describe('the question about two sets of invoices', () => {
  const ask = (local: AppData, file: AppData) =>
    driveText({
      ...view,
      state: IDLE,
      link: { kind: 'conflict', name: 'x', local, file, fileText: '', foreign: false },
    });
  const QUESTION = 'Na Google Disku jsou jiné faktury než tady. Které chceš nechat?';

  it('promises the other ones as a download to this device, a phone as well, when either choice gives some up', () => {
    expect(ask(withInvoices('001', '009'), withInvoices('001', '002'))).toBe(
      `${QUESTION} Ty druhé z Invoo zmizí, ale stáhnu ti je sem do zařízení.`,
    );
    const changed = { ...emptyAppData(), invoices: [fixtureInvoice({ id: '001', number: '001', note: 'jinak' })] };
    expect(ask(changed, withInvoices('001'))).toContain('Ty druhé z Invoo zmizí');
  });

  it('does not say that invoices disappear when one side holds all of the other', () => {
    expect(ask(withInvoices('001'), withInvoices('001', '002'))).toBe(QUESTION);
    expect(ask(withInvoices('001', '002'), withInvoices('001'))).toBe(QUESTION);
  });

  it('does not speak of other invoices when only the rest differs', () => {
    const local = { ...withInvoices('001'), supplier: fixtureProfile() };
    expect(ask(local, withInvoices('001'))).toBe('Na Google Disku jsou jiné údaje než tady. Které chceš nechat?');
  });
});

describe('connectText', () => {
  const offline = problem('offline');
  it.each<[string, Parameters<typeof connectText>, string | null]>([
    [
      'Google that could not be reached after the connection',
      ['unsettled', { link: offline, place: 'drive', state: IDLE }],
      'Google Disk je připojený. Faktury tam pošlu, jakmile to půjde.',
    ],
    [
      'a browser that does not remember the link',
      ['unsettled', { link: { kind: 'unavailable', linked: false }, place: null, state: IDLE }],
      'Prohlížeč nedovolil Invoo zapamatovat si Google Disk, proto se nepřipojil.',
    ],
    ['what the notice says already', ['unsettled', { link: problem('full'), place: 'drive', state: IDLE }], null],
    [
      'a question that waits for the answer before anything is saved there',
      [
        'unsettled',
        {
          link: {
            kind: 'conflict',
            name: 'x',
            local: emptyAppData(),
            file: emptyAppData(),
            fileText: '',
            foreign: false,
          },
          place: 'drive',
          state: IDLE,
        },
      ],
      'Google Disk je připojený. Ještě vyber, které faktury chceš nechat.',
    ],
    [
      'something begun and not finished, which need not be a thing to save',
      ['held', { link: { kind: 'off' }, place: null, state: IDLE }],
      'Nejdřív dokonči nebo zruš, co máš rozdělané, a pak to zkus znovu.',
    ],
    [
      'a sign-in begun elsewhere',
      ['unknown', { link: { kind: 'off' }, place: null, state: IDLE }],
      'Přihlášení ke Googlu se tady nedokončilo. Zkus to prosím znovu v tomhle okně.',
    ],
  ])('for %s', (_case, args, text) => {
    expect(connectText(...args)).toBe(text);
  });
});

describe('with a credit note', () => {
  const held = withInvoices('001');
  const credit = fixtureCredit(held.invoices[0]!);
  const local = { ...held, invoices: [...held.invoices, credit] };

  it('is counted and lost as a credit note', () => {
    expect(invoicesSummary(local)).toBe('1 faktura a 1 dobropis, poslední 001 z 02. 09. 2026');
    expect(choiceLoss('file', local, held)).toBe('Zmizí 1 dobropis: D2027-001.');
    expect(choiceLoss('file', local, emptyAppData())).toBe('Zmizí 1 faktura a 1 dobropis: 001, D2027-001.');
  });

  it('is named where its content differs', () => {
    const other = { ...local, invoices: [...held.invoices, { ...credit, note: 'jinak' }] };
    expect(changedOnSide('browser', local, other)).toMatch(/^Dobropis D2027-001 je tu /);
    expect(choiceLoss('browser', local, other)).toBe('Přepíše se dobropis D2027-001 z Google Disku.');
  });
});
