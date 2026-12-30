import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../storage/memoryStorage';
import { QuotaStorage } from '../test/quotaStorage';
import { readBackupSnooze, saveBackupSnooze } from './backupSnooze';

describe('backup snooze', () => {
  it('reads back the saved day', () => {
    const storage = new MemoryStorage();
    saveBackupSnooze(storage, '2026-03-31');
    expect(readBackupSnooze(storage)).toBe('2026-03-31');
  });

  it.each(['abc', '2026-13-45'])('ignores the stored value %s that is not a date', (value) => {
    const storage = new MemoryStorage();
    storage.setItem('invoo.backupReminder.v1', value);
    expect(readBackupSnooze(storage)).toBeNull();
  });

  it('does not throw when the storage refuses the write', () => {
    const storage = new QuotaStorage(0);
    expect(() => saveBackupSnooze(storage, '2026-03-31')).not.toThrow();
    expect(readBackupSnooze(storage)).toBeNull();
  });
});
