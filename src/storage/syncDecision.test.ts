import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureProfile } from '../test/invoiceFixture';
import { olderAppData } from '../test/olderAppData';
import { emptyAppData, type AppData } from './appData';
import { parseAppData } from './appDataSchema';
import { decideSync, withLaterBackupDate, type RemoteContent } from './syncDecision';
import { linkedFileText, type SyncVector } from './syncVector';

const blank = emptyAppData();
const withInvoice = (number: string): AppData => ({
  ...emptyAppData(),
  supplier: fixtureProfile(),
  invoices: [fixtureInvoice({ id: number, number })],
});
const A = withInvoice('2026-09-001');
const B = withInvoice('2026-09-002');
const C = withInvoice('2026-09-003');
const AB: AppData = { ...A, invoices: [...A.invoices, ...B.invoices] };

const HERE = 'aaaaaaaa';
const THERE = 'bbbbbbbb';
const THIRD = 'cccccccc';
/** The version the base is in these tests, and a file written by a computer that had it. */
const SEEN: SyncVector = { [HERE]: 2, [THERE]: 1 };
const LATER: SyncVector = { [HERE]: 2, [THERE]: 2 };
/** This link wrote the second write of HERE last. */
const OWN = { writer: HERE, counter: 2 };

const text = (data: AppData) => JSON.stringify(data);
const plain = (data: AppData): RemoteContent => ({ kind: 'data', data, text: text(data) });
const holds = (data: AppData, vector: SyncVector = LATER): RemoteContent => ({
  kind: 'data',
  data,
  text: linkedFileText(data, vector),
});
const empty: RemoteContent = { kind: 'empty', text: '' };

describe('decideSync', () => {
  it.each<[string, string | null, AppData, RemoteContent, boolean, string]>([
    ['1: a file just created is empty', null, A, empty, true, 'save'],
    ['2: an existing file is empty', text(A), A, empty, false, 'problem'],
    ['2: the file is not valid', text(A), A, { kind: 'invalid', text: '{' }, false, 'problem'],
    ['2: a created file is not valid', null, A, { kind: 'invalid', text: '{' }, true, 'problem'],
    ['2: the file is newer', text(A), A, { kind: 'newer' }, false, 'problem'],
    ['2: the file is too large', text(A), A, { kind: 'tooLarge' }, false, 'problem'],
    ['2: the file is missing', text(A), A, { kind: 'missing' }, false, 'problem'],
    ['2: the file cannot be read', text(A), A, { kind: 'unreadable' }, false, 'problem'],
    ['3: both hold the same, base unknown', null, A, holds(A), false, 'settle'],
    ['3: both changed to the same', text(A), B, holds(B), false, 'settle'],
    ['4: base unknown, nothing here', null, blank, holds(A), false, 'load'],
    ['5: base unknown, nothing in the file', null, A, holds(blank), false, 'save'],
    ['6: base unknown, both hold something else', null, A, holds(B), false, 'ask'],
    ['6: base unreadable, both hold something else', '{', A, holds(B), false, 'ask'],
    ['7: only the file changed, by one invoice more', text(A), A, holds(AB), false, 'load'],
    ['7: only the file changed, by an invoice deleted elsewhere', text(AB), AB, holds(A), false, 'load'],
    ['8: only the file changed, to nothing', text(A), A, holds(blank), false, 'ask'],
    ['9: only the browser changed', text(A), B, holds(A), false, 'save'],
    ['10: only the browser changed, to nothing', text(A), blank, holds(A), false, 'ask'],
    ['11: both changed', text(A), B, holds(C), false, 'ask'],
  ])('row %s', (_row, base, local, remote, created, expected) => {
    const seen = base === null ? {} : SEEN;
    expect(decideSync({ base, seen, ...OWN, local, remote, created, pending: false }).action).toBe(expected);
  });

  it.each([
    ['nothing here, the base known', text(A), blank, holds(A)],
    ['nothing here, the base unknown', null, blank, holds(A)],
    ['nothing in the file', text(A), A, holds(blank)],
    ['an invoice added here since', text(A), B, holds(A)],
    ['an invoice added in the file since', text(A), A, holds(AB)],
  ])('while a question is not answered asks again, with %s', (_case, base, local, remote) => {
    expect(decideSync({ base, seen: SEEN, ...OWN, local, remote, created: false, pending: true }).action).toBe('ask');
  });

  it('drops the question once both hold the same', () => {
    const input = {
      base: text(A),
      seen: SEEN,
      ...OWN,
      local: A,
      remote: holds(A, SEEN),
      created: false,
      pending: true,
    };
    expect(decideSync(input)).toEqual({ action: 'settle', advance: true, seen: SEEN });
  });

  it.each([2, 3, 4, 5, 6, 7] as const)(
    'sees no change in a base and a file of the older schema version %i',
    (version) => {
      const older = olderAppData(A, version);
      const migrated = parseAppData(older);
      const remote: RemoteContent = { kind: 'data', data: parseAppData(older), text: older };
      const input = { base: older, seen: SEEN, ...OWN, local: migrated, remote, created: false, pending: false };
      expect(decideSync(input)).toEqual({ action: 'settle', advance: false, seen: SEEN });
    },
  );

  it('sees no change when only the backup date differs', () => {
    const exported = { ...A, lastBackupAt: '2026-09-02' };
    const input = {
      base: text(A),
      seen: SEEN,
      ...OWN,
      local: exported,
      remote: holds(A, SEEN),
      created: false,
      pending: false,
    };
    expect(decideSync(input)).toEqual({ action: 'settle', advance: false, seen: SEEN });
  });
});

describe('decideSync, when only the file changed', () => {
  const decide = (remote: RemoteContent) =>
    decideSync({ base: text(A), seen: SEEN, ...OWN, local: A, remote, created: false, pending: false });

  it.each<[string, SyncVector]>([
    ['written by a computer that had the version here', LATER],
    ['written after that by a third computer', { ...LATER, [THIRD]: 1 }],
  ])('loads a file %s, and stands at its version', (_case, vector) => {
    expect(decide(holds(AB, vector))).toEqual({ action: 'load', file: AB, seen: vector });
  });

  it.each<[string, RemoteContent]>([
    ['with another content under the same version', holds(AB, SEEN)],
    ['an earlier upload of this browser the cloud brought back', holds(AB, { [HERE]: 1, [THERE]: 1 })],
    ['written by a computer that had not got the last write made here', holds(AB, { [HERE]: 1, [THERE]: 2 })],
    ['written by a third computer that had neither', holds(AB, { [THIRD]: 5 })],
    [
      'that names a later write under the id of this browser, which it never made',
      holds(AB, { [HERE]: 3, [THERE]: 1 }),
    ],
    ['put in its place as a plain backup', plain(AB)],
    ['whose vector is not valid', { kind: 'data', data: AB, text: JSON.stringify({ sync: { [HERE]: -1 }, ...AB }) }],
  ])('asks about a file %s', (_case, remote) => {
    expect(decide(remote)).toMatchObject({ action: 'ask', foreign: true, remember: false });
  });

  it('does not call a file foreign when the browser changed too', () => {
    const input = { base: text(A), seen: SEEN, ...OWN, local: B, remote: holds(C), created: false, pending: false };
    expect(decideSync(input)).toMatchObject({ action: 'ask', foreign: false });
  });
});

describe('decideSync, when both hold the same', () => {
  const settle = (base: string | null, seen: SyncVector, remote: RemoteContent) =>
    decideSync({ base, seen, ...OWN, local: A, remote, created: false, pending: false });

  it('records what the file contains beyond the version here', () => {
    const vector = { [HERE]: 1, [THERE]: 3 };
    expect(settle(text(A), SEEN, holds(A, vector))).toEqual({
      action: 'settle',
      advance: true,
      seen: { [HERE]: 2, [THERE]: 3 },
    });
  });

  it('stays at the version here when the cloud brought back an earlier upload with the same content', () => {
    expect(settle(text(A), SEEN, holds(A, { [HERE]: 1 }))).toEqual({ action: 'settle', advance: false, seen: SEEN });
  });

  it('stands at the version of the file when the base is not known', () => {
    expect(settle(null, {}, holds(A, LATER))).toEqual({ action: 'settle', advance: true, seen: LATER });
  });

  it('stands at the same version as any browser that takes over the same file without a vector', () => {
    const one = settle(null, {}, plain(A));
    const loaded = decideSync({
      base: null,
      seen: {},
      ...OWN,
      local: blank,
      remote: plain(A),
      created: false,
      pending: false,
    });
    expect(one).toMatchObject({ action: 'settle', advance: true });
    expect(loaded).toMatchObject({ action: 'load', seen: (one as { seen: SyncVector }).seen });
  });

  it('stands at another version than a browser that took over another file without a vector', () => {
    const one = decideSync({
      base: null,
      seen: {},
      ...OWN,
      local: A,
      remote: plain(A),
      created: false,
      pending: false,
    });
    const other = decideSync({
      base: null,
      seen: {},
      ...OWN,
      local: B,
      remote: plain(B),
      created: false,
      pending: false,
    });
    expect((one as { seen: SyncVector }).seen).not.toEqual((other as { seen: SyncVector }).seen);
  });
});

describe('withLaterBackupDate', () => {
  it.each([
    ['2026-09-02', '2026-08-01', '2026-09-02'],
    ['2026-08-01', '2026-09-02', '2026-09-02'],
    [null, '2026-08-01', '2026-08-01'],
    ['2026-08-01', null, '2026-08-01'],
  ])('for %s in the file and %s here keeps %s', (inFile, here, expected) => {
    const merged = withLaterBackupDate({ ...A, lastBackupAt: inFile }, { ...B, lastBackupAt: here });
    expect(merged.lastBackupAt).toBe(expected);
  });
});
