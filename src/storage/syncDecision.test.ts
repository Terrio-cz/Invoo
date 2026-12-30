import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureProfile } from '../test/invoiceFixture';
import { olderAppData } from '../test/olderAppData';
import { emptyAppData, type AppData } from './appData';
import { parseAppData } from './appDataSchema';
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
    expect(decideSync({ base, local, remote, created, pending: false }).action).toBe(expected);
  });

  it('names the invoices the file lacks', () => {
    const decision = decideSync({ base: text(AB), local: AB, remote: holds(A), created: false, pending: false });
    expect(decision).toMatchObject({ action: 'ask', missing: ['2026-09-002'] });
  });

  it.each([
    ['nothing here, the base known', text(A), blank, holds(A)],
    ['nothing here, the base unknown', null, blank, holds(A)],
    ['nothing in the file', text(A), A, holds(blank)],
    ['an invoice added here since', text(A), B, holds(A)],
    ['an invoice added in the file since', text(A), A, holds(AB)],
  ])('while a question is not answered asks again, with %s', (_case, base, local, remote) => {
    expect(decideSync({ base, local, remote, created: false, pending: true }).action).toBe('ask');
  });

  it('drops the question once both hold the same', () => {
    expect(decideSync({ base: text(A), local: A, remote: holds(A), created: false, pending: true })).toEqual({
      action: 'settle',
      advance: true,
    });
  });

  it.each([2, 3, 4] as const)('sees no change in a base and a file of the older schema version %i', (version) => {
    const older = olderAppData(A, version);
    const migrated = parseAppData(older);
    const remote: RemoteContent = { kind: 'data', data: parseAppData(older), text: older };
    expect(decideSync({ base: older, local: migrated, remote, created: false, pending: false })).toEqual({
      action: 'settle',
      advance: false,
    });
  });

  it('sees no change when only the backup date differs', () => {
    const exported = { ...A, lastBackupAt: '2026-09-02' };
    expect(decideSync({ base: text(A), local: exported, remote: holds(A), created: false, pending: false })).toEqual({
      action: 'settle',
      advance: false,
    });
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
