import { describe, expect, it } from 'vitest';
import { emptyProfile } from '../../../domain/supplierProfile';
import { ibanPreview } from './ibanPreview';

describe('ibanPreview', () => {
  it.each([
    ['', 'missing'],
    ['2000145398', 'invalid'],
    ['2000145399', 'valid'],
  ])('reports the account number "%s" as %s', (accountNumber, state) => {
    const profile = { ...emptyProfile(), accountPrefix: '19', accountNumber, bankCode: '0800' };

    expect(ibanPreview(profile).state).toBe(state);
  });
});
