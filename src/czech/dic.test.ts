import { describe, expect, it } from 'vitest';
import { isValidDic } from './dic';

describe('isValidDic', () => {
  it('accepts CZ with 8 to 10 digits', () => {
    expect(isValidDic('CZ00001121')).toBe(true);
    expect(isValidDic('cz 8001011234')).toBe(true);
  });

  it('rejects other forms', () => {
    expect(isValidDic('00001121')).toBe(false);
    expect(isValidDic('CZ1234567')).toBe(false);
    expect(isValidDic('SK00001121')).toBe(false);
  });
});
