import { describe, expect, it } from 'vitest';
import { isValidIco } from './ico';

describe('isValidIco', () => {
  it('accepts invented numbers with a correct check digit', () => {
    // 9·8 + 8·7 + 7·6 + 6·5 + 5·4 + 4·3 + 3·2 = 238, 238 mod 11 = 7, 11 − 7 = 4
    expect(isValidIco('98765434')).toBe(true);
    // 1·4 + 1·3 + 2·2 = 11, mod 11 = 0 → check digit 1
    expect(isValidIco('00001121')).toBe(true);
    // 4·3 = 12, mod 11 = 1 → check digit 0
    expect(isValidIco('00000400')).toBe(true);
    expect(isValidIco('987 654 34')).toBe(true);
  });

  it('rejects a wrong check digit or length', () => {
    expect(isValidIco('98765435')).toBe(false);
    expect(isValidIco('12345678')).toBe(false);
    expect(isValidIco('9876543')).toBe(false);
    expect(isValidIco('')).toBe(false);
  });
});
