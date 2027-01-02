import { describe, expect, it } from 'vitest';
import { readBankAccount } from './bankAccountText';

/** Characters a copied text brings along: the field shows nothing in their place, or only a gap. */
const UNSEEN = [
  ['soft hyphen', '\u00ad'],
  ['zero width space', '\u200b'],
  ['zero width non-joiner', '\u200c'],
  ['zero width joiner', '\u200d'],
  ['left-to-right mark', '\u200e'],
  ['left-to-right embedding', '\u202a'],
  ['pop directional formatting', '\u202c'],
  ['left-to-right override', '\u202d'],
  ['word joiner', '\u2060'],
  ['left-to-right isolate', '\u2066'],
  ['first strong isolate', '\u2068'],
  ['pop directional isolate', '\u2069'],
  ['byte order mark', '\ufeff'],
  ['tab', '\t'],
  ['newline', '\n'],
  ['line separator', '\u2028'],
  ['ideographic space', '\u3000'],
] as const;

describe('readBankAccount', () => {
  it.each([
    '19-2000145399/0800',
    ' 19 - 2000 145 399 / 0800 ',
    '19-2000145399\u00a0/\u00a00800',
    '19\u20132000145399\u20440800',
    '19-2000\u200b145399/0800',
    '000019-2000145399/0800',
    'č. ú.: 19-2000145399/0800',
    'č. ú.\u00ad19-2000145399/0800',
    'Číslo účtu 19-2000145399/0800',
    'č. účtu: 19-2000145399/0800',
    'Č.účtu 19-2000145399/0800',
    'č účtu 19-2000145399/0800',
    'CZ65 0800 0000 1920 0014 5399',
    'cz6508000000192000145399',
    'IBAN: CZ65 0800 0000 1920 0014 5399',
    'IBAN:\u200bCZ65 0800\u20600000 1920 0014 5399\u00ad',
  ])('reads "%s" as the one account 19-2000145399/0800', (text) => {
    expect(readBankAccount(text)).toEqual({
      state: 'valid',
      account: { prefix: '19', number: '2000145399', bankCode: '0800' },
      iban: 'CZ6508000000192000145399',
      bank: 'Česká spořitelna',
    });
  });

  it.each([
    '2000145399/0800',
    '0-2000145399/0800',
    '2000 145399/0800',
    '2000 145 399/0800',
    'CZ7908000000002000145399',
  ])('reads "%s" as an account without a prefix', (text) => {
    expect(readBankAccount(text)).toMatchObject({
      account: { prefix: '', number: '2000145399', bankCode: '0800' },
      iban: 'CZ7908000000002000145399',
    });
  });

  it.each(['19/0800', '0000000019/0800', 'CZ3308000000000000000019'])(
    'reads "%s" as the shortest number, two digits',
    (text) => {
      expect(readBankAccount(text)).toMatchObject({
        account: { prefix: '', number: '19', bankCode: '0800' },
        iban: 'CZ3308000000000000000019',
      });
    },
  );

  it.each([
    ['missingDash', '19 2000145399/0800'],
    ['missingDash', '19 2000 145 399/0800'],
    // Joined it is the valid account 1927.
    ['missingDash', '19 27/0800'],
    ['missingDash', '1 9 27/0800'],
    ['missingBank', '2000145399'],
    ['missingBank', '2000145399/'],
    ['bankLength', '2000145399/080'],
    ['bankLength', '2000145399/08000'],
    ['unknownBank', '19-2000145399/9999'],
    ['prefixCheck', '20-2000145399/0800'],
    ['numberCheck', '2000145398/0800'],
    ['zero', '0000000000/0800'],
    ['zero', 'CZ6108000000000000000000'],
    ['prefixLong', '1234567-2000145399/0800'],
    ['numberLong', '20001453990/0800'],
    ['numberLong', '2000145399 0800'],
    ['numberShort', '/0800'],
    ['numberShort', '19-'],
    ['ibanCheck', 'CZ6608000000192000145399'],
    // 99 passes mod 97 like the right check digits 02.
    ['ibanCheck', 'CZ9908000000001000002289'],
    ['ibanAccount', 'CZ4701000000001234567890'],
    ['unknownBank', 'CZ7799990000192000145399'],
    ['ibanShort', 'CZ650800000019200014539'],
    ['ibanLong', 'CZ65080000001920001453990'],
    ['foreign', 'SK31 1200 0000 1987 4263 7541'],
    ['foreign', 'SK3112000000198742637541'],
    ['foreign', 'sk31 1200 0000 1987 4263 7541'],
    ['foreign', 'DE89370400440532013000'],
    // Shaped like an IBAN, but mod 97 fails.
    ['unreadable', 'DE88370400440532013000'],
    // A bank's short name, not a country.
    ['unreadable', 'KB 1234567899/0100'],
    ['unreadable', 'KB 19-2000145399'],
    ['unreadable', 'KB 1234567899 0100'],
    ['unreadable', 'KB 19 2000145399 0800'],
    ['unreadable', '\u00b2000145399/0800'],
    ['unreadable', '19-2000145399/0800, 2000145399/0800'],
    ['unreadable', '19-2000145399/0800 2000145399/0800'],
    ['unreadable', '19-2000\u202e145399/0800'],
    // The prefix was lost on the way.
    ['unreadable', '-2000145399/0800'],
    ['unreadable', 'účet Jany'],
    ['unreadable', 'IBAN:'],
  ])('reports %s for "%s"', (problem, text) => {
    expect(readBankAccount(text)).toEqual({ state: 'problem', problem });
  });

  // Joined it is the valid account 1927.
  it.each(UNSEEN)('asks for the dash when a %s stands in its place', (_name, character) => {
    expect(readBankAccount(`19${character}27/0800`)).toEqual({ state: 'problem', problem: 'missingDash' });
  });

  it.each(UNSEEN)('reads the whole number around a %s', (_name, character) => {
    expect(readBankAccount(`2000${character}145399/0800`)).toMatchObject({
      account: { prefix: '', number: '2000145399', bankCode: '0800' },
    });
  });

  it.each(['', '   ', '\u00a0', '\u00ad', '\u200b \ufeff'])('takes blank text "%s" as no account', (text) => {
    expect(readBankAccount(text)).toEqual({ state: 'empty' });
  });
});
