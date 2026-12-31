import { describe, expect, it } from 'vitest';
import { emptyAppData, type AppData } from '../storage/appData';
import type { DriveConnectionState } from '../storage/driveConnection';
import type { LinkState } from '../storage/linkedFileState';
import { fixtureInvoice, fixtureProfile } from '../test/invoiceFixture';
import { choiceLoss, connectText, driveDifference, driveText, invoicesSummary, isDriveNoticed } from './driveText';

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
    expect(invoicesSummary(withInvoices('2026-09-001', '2026-09-002'))).toBe(
      '2 faktury, poslední 2026-09-001 z 02. 09. 2026',
    );
    expect(invoicesSummary(emptyAppData())).toBe('žádné faktury');
  });

  it('say what each choice takes away', () => {
    const [local, onDrive] = [withInvoices('009'), withInvoices('001', '002', '003', '004', '005')];
    expect(choiceLoss('file', local, onDrive)).toBe('Zmizí 1 faktura: 009.');
    expect(choiceLoss('browser', local, onDrive)).toBe('Zmizí 5 faktur: 001, 002, 003 a další 2.');
    expect(choiceLoss('file', withInvoices('001'), onDrive)).toBe('Žádná faktura nezmizí.');
  });

  it('name what else differs', () => {
    const local = { ...withInvoices('001', '002'), supplier: fixtureProfile() };
    const onDrive = { ...emptyAppData(), invoices: [fixtureInvoice({ id: '001', number: '001', note: 'jinak' })] };
    expect(driveDifference(local, onDrive)).toBe('obsah faktury 001; tvoje údaje');
    expect(driveDifference(withInvoices('001'), withInvoices('002'))).toBe('');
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
      'a sign-in begun elsewhere',
      ['unknown', { link: { kind: 'off' }, place: null, state: IDLE }],
      'Přihlášení ke Googlu se tady nedokončilo. Zkus to prosím znovu v tomhle okně.',
    ],
  ])('for %s', (_case, args, text) => {
    expect(connectText(...args)).toBe(text);
  });
});
