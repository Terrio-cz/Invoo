import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyAppData, type AppData } from '../../storage/appData';
import { DATA_KEY } from '../../storage/appDataStorage';
import type { LinkedFileSnapshot, LinkState } from '../../storage/linkedFileState';
import type { DriveConnectionState } from '../../storage/driveConnection';
import { MemoryStorage } from '../../storage/memoryStorage';
import { DriveComputer } from '../../test/driveComputer';
import { FakeDrive } from '../../test/fakeDrive';
import { fixtureInvoice, fixtureProfile } from '../../test/invoiceFixture';
import { closeDriveOffer } from '../driveOfferClosed';
import { LinkedFileContext } from '../linkedFileContext';
import { StoreProvider } from '../StoreProvider';
import { BackupReminder } from './BackupReminder';
import { DriveCard } from './DriveCard';
import { DriveLeaving } from './DriveLeaving';
import { DriveOffer } from './DriveOffer';
import { DriveReturning } from './DriveReturning';
import { LinkedFileCard } from './LinkedFileCard';
import { LinkedFileNotice } from './LinkedFileNotice';

const storage = new MemoryStorage();
let computer: DriveComputer;

beforeAll(async () => {
  vi.useFakeTimers();
  computer = await DriveComputer.open(new FakeDrive());
  vi.useRealTimers();
});

beforeEach(() => {
  storage.clear();
  vi.stubGlobal('window', { localStorage: storage, location: { hash: '' } });
});

const NAME = 'Invoo – data faktur.json';
const withInvoices = (...numbers: string[]): AppData => ({
  ...emptyAppData(),
  supplier: fixtureProfile(),
  invoices: numbers.map((number) => fixtureInvoice({ id: number, number })),
});

interface Shown extends Partial<LinkedFileSnapshot> {
  state?: Partial<DriveConnectionState>;
  data?: AppData;
  online?: boolean;
  /** Where files on the disk cannot be linked, as in Firefox and Safari. */
  noFiles?: boolean;
}

function show(element: ReactNode, { state, data, online = true, noFiles = false, ...snapshot }: Shown): string {
  if (data) storage.setItem(DATA_KEY, JSON.stringify(data));
  const { connection, tab } = computer;
  const value = {
    support: noFiles ? ('unsupported' as const) : ('ok' as const),
    sync: noFiles ? null : tab.sync,
    engine: tab.sync,
    drive: {
      connection,
      state: { phase: 'idle' as const, needsUser: false, other: null, ...state },
      online,
    },
    link: { kind: 'off' as const },
    place: null,
    email: null,
    savedAt: null,
    replaced: null,
    ...snapshot,
  };
  return renderToStaticMarkup(
    <StoreProvider>
      <LinkedFileContext value={value}>{element}</LinkedFileContext>
    </StoreProvider>,
  );
}

const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)/g)].map((match) => match[1]);
const onDrive = (link: LinkState): Shown => ({ link, place: 'drive', email: 'jana@example.test' });
const problem = (kind: 'missing' | 'invalid' | 'newer' | 'full' | 'offline' | 'write'): LinkState => ({
  kind: 'problem',
  name: NAME,
  problem: kind,
  text: kind === 'invalid' ? '{' : null,
});
const conflict: LinkState = {
  kind: 'conflict',
  name: NAME,
  local: withInvoices('009'),
  file: withInvoices('001', '002'),
  fileText: '',
  foreign: false,
};
const DISCONNECT = 'Odpojit Google Disk';

describe('DriveCard', () => {
  it.each<[string, Shown, string, string[]]>([
    ['nothing connected', {}, 'faktury se pak ukládají samy', ['Zálohovat na Google Disk']],
    ['saved invoices', onDrive({ kind: 'saved', name: NAME, savedAt: null }), 'Účet jana@example.test.', [DISCONNECT]],
    ['being offline', onDrive(problem('offline')), 'Jsi bez internetu.', [DISCONNECT]],
    ['a full Drive', onDrive(problem('full')), 'už není místo', ['Zkusit znovu', DISCONNECT]],
    ['deleted invoices', onDrive(problem('missing')), 'někdo smazal', ['Uložit je tam znovu', DISCONNECT]],
    ['damaged invoices', onDrive(problem('invalid')), 'se poškodily', ['Uložit je tam znovu', DISCONNECT]],
    ['a newer Invoo', onDrive(problem('newer')), 'novější Invoo', ['Načíst novou verzi', DISCONNECT]],
    [
      'an access only the user can renew',
      { ...onDrive({ kind: 'permission', name: NAME, permission: 'prompt' }), state: { needsUser: true } },
      'Google chce, aby ses znovu přihlásil.',
      ['Přihlásit se znovu', DISCONNECT],
    ],
    [
      'another account',
      {
        ...onDrive({ kind: 'permission', name: NAME, permission: 'prompt' }),
        state: { other: { signedIn: 'petr@example.test', linked: 'jana@example.test' } },
      },
      'Tohle je jiný účet Google (petr@example.test).',
      ['Přihlásit se znovu', 'Použít tenhle účet', DISCONNECT],
    ],
    [
      'a disconnection under way',
      { ...onDrive({ kind: 'saving', name: NAME }), state: { phase: 'disconnecting' } },
      'Odpojuju Google Disk…',
      [],
    ],
    ['a connection under way', { state: { phase: 'finishing' } }, 'Připojuju Google Disk…', []],
  ])('with %s says so and offers what helps', (_case, shown, text, offered) => {
    const html = show(<DriveCard />, shown);
    expect(html).toContain(text);
    expect(buttons(html)).toEqual(offered);
  });

  it('is not there where Google Drive cannot be connected', () => {
    const { tab } = computer;
    const nothing = {
      support: 'ok' as const,
      sync: tab.sync,
      engine: tab.sync,
      drive: null,
      link: { kind: 'off' as const },
    };
    const html = renderToStaticMarkup(
      <LinkedFileContext value={{ ...nothing, place: null, email: null, savedAt: null, replaced: null }}>
        <DriveCard />
      </LinkedFileContext>,
    );
    expect(html).toBe('');
  });

  it('names the invoices given up by an earlier choice as invoices', () => {
    const replaced = { source: 'browser' as const, at: '2026-09-02T08:00:00.000Z' };
    const html = show(<DriveCard />, { ...onDrive({ kind: 'saved', name: NAME, savedAt: null }), replaced });
    expect(html).toContain('Nahrazené faktury z 02. 09. 2026');
    expect(html).not.toMatch(/verz|dat z/);
  });
});

describe('the notice on every page', () => {
  const notice = <LinkedFileNotice onClose={() => {}} />;

  it.each<[string, Shown, string[]]>([
    ['deleted invoices', onDrive(problem('missing')), ['Uložit je tam znovu']],
    ['a question', onDrive(conflict), ['Nechat tyhle', 'Nechat tyhle', 'Rozhodnout později']],
    ['a forgotten link', { link: { kind: 'forgotten' } }, ['Zálohovat na Google Disk', 'Připojit existující soubor']],
    ['a forgotten link without files', { link: { kind: 'forgotten' }, noFiles: true }, ['Zálohovat na Google Disk']],
  ])('for %s offers what helps', (_case, shown, offered) => {
    expect(buttons(show(notice, shown))).toEqual(offered);
  });

  it.each<[string, Shown]>([
    ['being offline', onDrive(problem('offline'))],
    ['saved invoices', onDrive({ kind: 'saved', name: NAME, savedAt: null })],
    ['a disconnection under way', { ...onDrive(problem('missing')), state: { phase: 'disconnecting' } }],
  ])('for %s stays away', (_case, shown) => {
    expect(show(notice, shown)).toBe('');
  });
});

describe('DriveOffer', () => {
  const offer = <DriveOffer onClose={() => {}} />;

  it('comes with the first invoice', () => {
    expect(show(offer, { data: emptyAppData() })).toBe('');
    expect(buttons(show(offer, { data: withInvoices('001') }))).toEqual(['Zálohovat na Google Disk', 'Teď ne']);
  });

  it('does not come again once it was closed', () => {
    closeDriveOffer(storage);
    expect(show(offer, { data: withInvoices('001') })).toBe('');
  });

  it('does not come to a linked file', () => {
    const link: LinkState = { kind: 'saved', name: 'data.json', savedAt: null };
    expect(show(offer, { data: withInvoices('001'), link, place: 'file' })).toBe('');
  });
});

describe('DriveReturning', () => {
  it('offers to sign in only to a browser without any data', () => {
    expect(buttons(show(<DriveReturning />, { data: emptyAppData() }))).toEqual(['Přihlásit se']);
    expect(show(<DriveReturning />, { data: withInvoices('001') })).toBe('');
  });
});

describe('BackupReminder with an older backup', () => {
  const data = { ...withInvoices('001', '002', '003'), lastBackupAt: '2026-01-02' };
  const reminder = <BackupReminder hidden={false} onClose={() => {}} />;

  it('speaks of Google Drive where the main button leads there', () => {
    const html = show(reminder, { data });
    expect(html).toContain(
      'Poslední záloha je z 02. 01. 2026. Nech si faktury ukládat na Google Disk, ať o nic nepřijdeš',
    );
    expect(buttons(html)[0]).toBe('Zálohovat na Google Disk');
  });
});

describe('the page before it leaves for Google', () => {
  it('says what is going on', () => {
    expect(renderToStaticMarkup(<DriveLeaving connecting />)).toContain('Připojuju Google Disk…');
    expect(renderToStaticMarkup(<DriveLeaving connecting={false} />)).toContain('Načítám tvoje faktury…');
  });
});

describe('LinkedFileCard with Google Drive connected', () => {
  it('says how to get to a file', () => {
    const { sync } = computer.tab;
    const html = renderToStaticMarkup(
      <LinkedFileCard support="ok" sync={sync} link={{ kind: 'off' }} replaced={null} place="drive" />,
    );
    expect(html).toContain('Kdybys je chtěl ukládat radši do souboru, nejdřív Google Disk odpoj.');
  });
});
