import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureProfile } from '../test/invoiceFixture';
import { emptyAppData, type AppData } from './appData';
import { recommendedVersion } from './versionDiff';

const EARLY = '2026-09-02T08:00:00.000Z';
const LATE = '2026-09-02T09:00:00.000Z';
const data = (...invoices: [id: string, savedAt: string][]): AppData => ({
  ...emptyAppData(),
  supplier: fixtureProfile(),
  invoices: invoices.map(([id, savedAt]) => fixtureInvoice({ id, number: id, savedAt })),
});

describe('recommendedVersion', () => {
  it.each([
    ['nothing here', emptyAppData(), data(['001', EARLY]), 'file'],
    ['nothing there', data(['001', EARLY]), emptyAppData(), 'browser'],
    ['one more invoice here', data(['001', EARLY], ['002', EARLY]), data(['001', LATE]), 'browser'],
    ['one more invoice there', data(['001', LATE]), data(['001', EARLY], ['002', EARLY]), 'file'],
    ['other invoices on both sides, the last saved here', data(['001', LATE]), data(['002', EARLY]), 'browser'],
    ['other invoices on both sides, the last saved there', data(['001', EARLY]), data(['002', LATE]), 'file'],
    ['the same invoices, the last saved here', data(['001', LATE]), data(['001', EARLY]), 'browser'],
    ['the same invoices saved in the same moment', data(['001', EARLY]), data(['001', EARLY]), 'file'],
  ])('with %s', (_case, local, file, expected) => {
    expect(recommendedVersion(local, file)).toBe(expected);
  });
});
