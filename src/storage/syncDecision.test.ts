import { describe, expect, it } from 'vitest';
import type { Invoice } from '../domain/invoice';
import { fixtureInvoice, fixtureItem, fixtureProfile } from '../test/invoiceFixture';
import { olderAppData } from '../test/olderAppData';
import { emptyAppData, type AppData } from './appData';
import { parseAppData } from './appDataSchema';
import { withOwnChanges } from './ownChanges';
import { decideSync, withLaterBackupDate, type RemoteContent } from './syncDecision';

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

const text = (data: AppData) => JSON.stringify(data);
const holds = (data: AppData): RemoteContent => ({ kind: 'data', data, text: text(data) });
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
    ['7a: only the file changed, and lacks an invoice', text(AB), AB, holds(A), false, 'ask'],
    ['8: only the file changed, to nothing', text(A), A, holds(blank), false, 'ask'],
    ['9: only the browser changed', text(A), B, holds(A), false, 'save'],
    ['10: only the browser changed, to nothing', text(A), blank, holds(A), false, 'ask'],
    ['11: both changed', text(A), B, holds(C), false, 'ask'],
  ])('row %s', (_row, base, local, remote, created, expected) => {
    expect(decideSync({ base, own: [], local, remote, created, pending: false }).action).toBe(expected);
  });

  it('names the invoices the file lacks', () => {
    const decision = decideSync({
      base: text(AB),
      own: [],
      local: AB,
      remote: holds(A),
      created: false,
      pending: false,
    });
    expect(decision).toMatchObject({ action: 'ask', gaps: { missing: ['2026-09-002'], different: [], other: false } });
  });

  it.each([
    ['nothing here, the base known', text(A), blank, holds(A)],
    ['nothing here, the base unknown', null, blank, holds(A)],
    ['nothing in the file', text(A), A, holds(blank)],
    ['an invoice added here since', text(A), B, holds(A)],
    ['an invoice added in the file since', text(A), A, holds(AB)],
  ])('while a question is not answered asks again, with %s', (_case, base, local, remote) => {
    expect(decideSync({ base, own: [], local, remote, created: false, pending: true }).action).toBe('ask');
  });

  it('drops the question once both hold the same', () => {
    expect(decideSync({ base: text(A), own: [], local: A, remote: holds(A), created: false, pending: true })).toEqual({
      action: 'settle',
      advance: true,
    });
  });

  it.each([2, 3, 4] as const)('sees no change in a base and a file of the older schema version %i', (version) => {
    const older = olderAppData(A, version);
    const migrated = parseAppData(older);
    const remote: RemoteContent = { kind: 'data', data: parseAppData(older), text: older };
    expect(decideSync({ base: older, own: [], local: migrated, remote, created: false, pending: false })).toEqual({
      action: 'settle',
      advance: false,
    });
  });

  it('sees no change when only the backup date differs', () => {
    const exported = { ...A, lastBackupAt: '2026-09-02' };
    const input = { base: text(A), own: [], local: exported, remote: holds(A), created: false, pending: false };
    expect(decideSync(input)).toEqual({
      action: 'settle',
      advance: false,
    });
  });
});

describe('decideSync, when only the file changed', () => {
  const saved = (overrides: Partial<Invoice> = {}) =>
    fixtureInvoice({ savedAt: '2026-09-02T08:00:00.000Z', ...overrides });
  const withOne = (invoice: Invoice): AppData => ({
    ...emptyAppData(),
    supplier: fixtureProfile(),
    invoices: [invoice],
  });
  const here = withOne(saved());
  const decide = (local: AppData, file: AppData) =>
    decideSync({ base: text(local), own: [], local, remote: holds(file), created: false, pending: false });

  it.each<[string, Invoice, Invoice]>([
    ['edited elsewhere later', saved(), saved({ note: 'Jinde', savedAt: '2026-09-03T08:00:00.000Z' })],
    ['marked as paid elsewhere', saved(), saved({ paid: true, paidAt: '2026-09-03' })],
    [
      'saved elsewhere for the first time since its migration',
      saved({ savedAt: '' }),
      saved({ note: 'Jinde', savedAt: '2026-09-03T08:00:00.000Z' }),
    ],
  ])('loads an invoice %s that has a row in common with the one here', (_case, local, file) => {
    expect(decide(withOne(local), withOne(file)).action).toBe('load');
  });

  it.each<[string, Invoice]>([
    [
      'another invoice of the same number, made on another computer',
      saved({ items: [fixtureItem('Školení', '1', 50_000)], savedAt: '2026-09-03T08:00:00.000Z' }),
    ],
    ['a version saved earlier than the one here', saved({ note: 'Starší', savedAt: '2026-09-01T08:00:00.000Z' })],
    ['a version whose time of saving cannot be read', saved({ note: 'Jinde', savedAt: 'včera' })],
    ['another invoice without any row', saved({ items: [], savedAt: '2026-09-03T08:00:00.000Z' })],
  ])('asks about %s under the same id', (_case, invoice) => {
    expect(decide(here, withOne(invoice))).toMatchObject({
      action: 'ask',
      gaps: { missing: [], different: ['2026-09-001'], other: false },
    });
  });

  it('asks about a file that lost the supplier', () => {
    expect(decide(here, { ...here, supplier: null })).toMatchObject({
      action: 'ask',
      gaps: { missing: [], different: [], other: true },
    });
  });
});

describe('decideSync, when only the file changed and this browser has written changes of its own', () => {
  const row = (id: string, price: number) => fixtureItem('Práce', '1', price, 0, id);
  const withRows = (savedAt: string, ...rows: ReturnType<typeof row>[]): AppData => ({
    ...emptyAppData(),
    supplier: fixtureProfile(),
    invoices: [fixtureInvoice({ savedAt, items: rows })],
  });
  const read = (data: AppData) => parseAppData(text(data));
  const decide = (before: AppData, local: AppData, file: AppData) =>
    decideSync({
      base: text(local),
      own: withOwnChanges([], read(before), read(local)),
      local,
      remote: holds(file),
      created: false,
      pending: false,
    });

  it('asks when the row whose price was changed here is gone from the file', () => {
    const before = withRows('2026-09-02T08:00:00.000Z', row('a', 100), row('b', 200));
    const local = withRows('2026-09-02T09:00:00.000Z', row('a', 150), row('b', 200));
    const file = withRows('2026-09-02T10:00:00.000Z', row('b', 200));
    expect(decide(before, local, file)).toMatchObject({ action: 'ask', gaps: { different: ['2026-09-001'] } });
  });

  it('loads when the file holds the price changed here and another row was changed elsewhere', () => {
    const before = withRows('2026-09-02T08:00:00.000Z', row('a', 100), row('b', 200));
    const local = withRows('2026-09-02T09:00:00.000Z', row('a', 150), row('b', 200));
    const file = withRows('2026-09-02T10:00:00.000Z', row('a', 150), row('b', 250));
    expect(decide(before, local, file).action).toBe('load');
  });

  it('asks when a customer saved here under the name __proto__ is not in the file', () => {
    const local = { ...A, customers: [{ ...fixtureInvoice().customer, name: '__proto__' }] };
    expect(decide(A, local, AB)).toMatchObject({ action: 'ask', gaps: { missing: [], different: [], other: true } });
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
