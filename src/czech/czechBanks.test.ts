import { describe, expect, it } from 'vitest';
import { readBankAccount } from './bankAccountText';

// Copied from the code list of the Czech National Bank no. 257, valid from 2027-01-04.
const CODES = `
  0100 0300 0600 0710 0800 2010 2060 2070 2100 2200 2220 2250 2600 2700 3030 3060 3500 4300 5500 5800
  6000 6200 6210 6300 6363 6600 6700 6800 7101 7910 7950 7960 7970 7990 8030 8040 8060 8090 8150 8198
  8220 8250 8255 8265 8500 8610 8620 8660
`
  .trim()
  .split(/\s+/);

describe('bank codes', () => {
  it.each(CODES)('knows the bank of an account at %s', (code) => {
    expect(readBankAccount(`2000145399/${code}`)).toMatchObject({
      state: 'valid',
      account: { prefix: '', number: '2000145399', bankCode: code },
    });
  });
});
