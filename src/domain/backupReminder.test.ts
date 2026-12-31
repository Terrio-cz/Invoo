import { describe, expect, it } from 'vitest';
import { backupReminder } from './backupReminder';

const base = {
  invoiceCount: 5,
  lastBackupAt: null,
  snoozedOn: null,
  today: '2026-03-31',
  persistent: true,
  canWrite: true,
  legacyBlocking: false,
  fileSaved: false,
};

describe('backupReminder', () => {
  it.each([
    [0, null],
    [2, null],
    [3, 'never'],
  ])('with %i invoices and no backup yet answers %s', (invoiceCount, expected) => {
    expect(backupReminder({ ...base, invoiceCount })).toBe(expected);
  });

  it.each([
    ['the browser blocks storage', { persistent: false }],
    ['saving is off', { canWrite: false }],
    ['the Invokit data do not fit', { legacyBlocking: true }],
    ['the linked file is saved', { fileSaved: true }],
  ])('stays silent when %s', (_case, state) => {
    expect(backupReminder({ ...base, ...state })).toBeNull();
  });

  // The span crosses the March DST change and a month end.
  it.each([
    ['30 days old', 1, '2026-03-01', null],
    ['31 days old', 1, '2026-02-28', 'old'],
    ['31 days old with no invoices', 0, '2026-02-28', null],
    ['dated 1 day ahead', 1, '2026-04-01', null],
    ['dated 2 days ahead', 1, '2026-04-02', 'old'],
  ])('for a backup %s answers by its date', (_case, invoiceCount, lastBackupAt, expected) => {
    expect(backupReminder({ ...base, invoiceCount, lastBackupAt })).toBe(expected);
  });

  it.each([
    ['on the same day', '2026-03-31', null],
    ['6 days ago', '2026-03-25', null],
    ['7 days ago', '2026-03-24', 'never'],
    ['dated in the future', '2026-04-15', 'never'],
  ])('after a snooze %s answers by the snooze age', (_case, snoozedOn, expected) => {
    expect(backupReminder({ ...base, snoozedOn })).toBe(expected);
  });
});
