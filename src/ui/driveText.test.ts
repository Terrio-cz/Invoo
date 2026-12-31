import { describe, expect, it } from 'vitest';
import { emptyAppData, type AppData } from '../storage/appData';
import type { DriveConnectionState } from '../storage/driveConnection';
import type { LinkState } from '../storage/linkedFileState';
import { fixtureInvoice, fixtureProfile } from '../test/invoiceFixture';
import { driveDifference, driveText, invoicesSummary, isDriveNoticed } from './driveText';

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

  it('are compared by number', () => {
    const local = { ...withInvoices('001', '002'), supplier: fixtureProfile() };
    expect(driveDifference(local, withInvoices('001', '003'))).toBe('jen tady: 002; jen na Disku: 003; tvoje údaje');
  });
});
