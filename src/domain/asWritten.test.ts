import { describe, expect, it } from 'vitest';
import { asWritten } from './asWritten';
import { emptyParty } from './invoice';

describe('asWritten', () => {
  it('tells apart two customers whose IČO and name give the same text when joined', () => {
    const first = asWritten({ ...emptyParty(), name: 'X', ico: '12-3' });
    expect(asWritten({ ...emptyParty(), name: '3-X', ico: '12' })).not.toBe(first);
  });
});
