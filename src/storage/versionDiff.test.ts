import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureProfile } from '../test/invoiceFixture';
import { emptyAppData, type AppData } from './appData';
import { lastVersionDiff, recommendedVersion } from './versionDiff';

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
    [
      'one new invoice here and all the older ones there',
      data(['009', LATE]),
      data(['001', EARLY], ['002', EARLY], ['003', EARLY]),
      'file',
    ],
    [
      'more invoices here than the one there',
      data(['001', EARLY], ['002', EARLY], ['003', EARLY]),
      data(['009', LATE]),
      'browser',
    ],
    ['as many other invoices on both sides, the last saved here', data(['001', LATE]), data(['002', EARLY]), 'file'],
    // The first invoice of a month made on a new device has the number of the one on the Drive.
    ['the same number with another invoice, saved last here', data(['001', LATE]), data(['001', EARLY]), 'file'],
    [
      'the same number with another invoice here, beside all the others there',
      data(['001', LATE]),
      data(['001', EARLY], ['002', EARLY]),
      'file',
    ],
    ['the same invoices saved in the same moment', data(['001', EARLY]), data(['001', EARLY]), 'file'],
  ])('with %s', (_case, local, file, expected) => {
    expect(recommendedVersion(local, file)).toBe(expected);
  });
});

describe('lastVersionDiff', () => {
  it('compares the same pair once, and another pair anew', () => {
    const [local, file] = [data(['001', EARLY]), data(['002', EARLY])];
    const first = lastVersionDiff(local, file);
    expect(lastVersionDiff(local, file)).toBe(first);
    expect(lastVersionDiff(file, local).onlyLocal).toEqual(['002']);
  });
});
