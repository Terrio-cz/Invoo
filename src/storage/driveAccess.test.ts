import { describe, expect, it } from 'vitest';
import { DRIVE_ACCESS_KEY, DriveAccess } from './driveAccess';
import { MemoryStorage } from './memoryStorage';

const NOW = Date.parse('2026-09-02T08:00:00.000Z');
const HOUR = 3_600_000;
const jana = { id: 'jana', email: null };

describe('DriveAccess', () => {
  it('keeps the newer access another tab got while Google refused the old one', () => {
    const access = new DriveAccess(new MemoryStorage(), () => NOW);
    access.write({ token: 'newer', expiresAt: NOW + HOUR, account: jana });
    access.drop('older');
    expect(access.tokenFor('jana')).toBe('newer');
  });

  it.each([
    ['text that is no JSON', '{'],
    ['an access without its end', '{"token":"a"}'],
    ['a list', '["a"]'],
  ])('reads %s as no access', (_case, stored) => {
    const storage = new MemoryStorage();
    storage.setItem(DRIVE_ACCESS_KEY, stored);
    expect(new DriveAccess(storage, () => NOW).read()).toBeNull();
  });

  it('removes an access from the storage two minutes before its end', () => {
    const storage = new MemoryStorage();
    const access = new DriveAccess(storage, () => NOW);
    access.write({ token: 'a', expiresAt: NOW + 120_000, account: jana });
    expect(access.read()).toBeNull();
    expect(storage.getItem(DRIVE_ACCESS_KEY)).toBeNull();
  });
});
