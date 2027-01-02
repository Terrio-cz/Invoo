import { describe, expect, it } from 'vitest';
import { QuotaStorage } from '../test/quotaStorage';
import { keepChoice, readKeptChoice } from './keptChoice';

describe('kept choice', () => {
  it('is read again for the visit when the storage refuses the write', () => {
    const storage = new QuotaStorage(0);
    keepChoice(storage, 'k', 'closed');
    expect(readKeptChoice(storage, 'k')).toBe('closed');
  });

  it('gives way to a later choice the storage takes', () => {
    const storage = new QuotaStorage(5);
    keepChoice(storage, 'k', 'refused');
    keepChoice(storage, 'k', 'ok');
    expect(readKeptChoice(storage, 'k')).toBe('ok');
  });
});
