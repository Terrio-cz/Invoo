import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../storage/memoryStorage';
import { QuotaStorage } from '../test/quotaStorage';
import { readSalesRecordAnswer, saveSalesRecordAnswer } from './salesRecordAnswer';

describe('sales record answer', () => {
  it.each(['remote', 'onSite', 'read'] as const)('reads back the saved answer %s', (answer) => {
    const storage = new MemoryStorage();
    saveSalesRecordAnswer(storage, answer);
    expect(readSalesRecordAnswer(storage)).toBe(answer);
  });

  it.each(['', 'yes', '__proto__'])('ignores the damaged stored value "%s", so the question comes again', (value) => {
    const storage = new MemoryStorage();
    storage.setItem('invoo.salesRecords.v1', value);
    expect(readSalesRecordAnswer(storage)).toBeNull();
  });

  it('does not throw when the storage refuses the write', () => {
    const storage = new QuotaStorage(0);
    expect(() => saveSalesRecordAnswer(storage, 'remote')).not.toThrow();
    expect(readSalesRecordAnswer(storage)).toBeNull();
  });
});
