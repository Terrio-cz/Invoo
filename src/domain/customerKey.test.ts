import { describe, expect, it } from 'vitest';
import { customerKey } from './customerKey';
import { emptyParty } from './invoice';

describe('customerKey', () => {
  it.each([
    ['an IČO that passes its check', '90000005', '90000005'],
    ['a valid IČO written with spaces', '900 00 005', '90000005'],
    ['the name when the IČO fails its check', '12345678', 'alfa s.r.o.'],
    ['the name when the IČO is blank', '', 'alfa s.r.o.'],
    ['the name when the IČO lost its leading zeros', '1121', 'alfa s.r.o.'],
  ])('is %s', (_, ico, key) => {
    expect(customerKey({ ...emptyParty(), name: ' Alfa s.r.o. ', ico })).toBe(key);
  });
});
