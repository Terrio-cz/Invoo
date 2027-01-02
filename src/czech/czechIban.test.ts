import { describe, expect, it } from 'vitest';
import {
  czechAccountToIban,
  formatCzechAccount,
  formatIban,
  ibanToCzechAccount,
  isValidIban,
  parseCzechAccount,
} from './czechIban';

describe('czechAccountToIban', () => {
  it('converts an account with a prefix', () => {
    expect(czechAccountToIban('19-2000145399/0800')).toBe('CZ6508000000192000145399');
  });

  it('converts an account without a prefix and ignores spaces', () => {
    expect(czechAccountToIban(' 1234567899 / 0100 ')).toBe('CZ9501000000001234567899');
  });

  it('produces an IBAN that passes the ISO 13616 check', () => {
    const iban = czechAccountToIban('1234567899/0100') ?? '';
    const numeric = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
    expect([...numeric].reduce((rest, d) => (rest * 10 + Number(d)) % 97, 0)).toBe(1);
  });

  it('rejects a number that fails the mod-11 check or has no bank code', () => {
    expect(czechAccountToIban('1234567890/0100')).toBeNull();
    expect(czechAccountToIban('1234567899')).toBeNull();
  });

  it.each(['00/0800', '0000000000/0800', '19-0000000000/0800'])('refuses the all-zero number in %s', (account) => {
    expect(czechAccountToIban(account)).toBeNull();
  });

  it('converts an account whose prefix is zero', () => {
    expect(czechAccountToIban('0-2000145399/0800')).toBe('CZ7908000000002000145399');
  });

  it('groups by four', () => {
    expect(formatIban('CZ6508000000192000145399')).toBe('CZ65 0800 0000 1920 0014 5399');
  });
});

describe('parseCzechAccount and formatCzechAccount', () => {
  it('splits and joins the parts', () => {
    expect(parseCzechAccount('19-2000145399/0800')).toEqual({ prefix: '19', number: '2000145399', bankCode: '0800' });
    expect(parseCzechAccount(' 1234567899 / 0100 ')).toEqual({ prefix: '', number: '1234567899', bankCode: '0100' });
    expect(parseCzechAccount('CZ6508000000192000145399')).toBeNull();
    expect(formatCzechAccount({ prefix: '19', number: '2000145399', bankCode: '0800' })).toBe('19-2000145399/0800');
    expect(formatCzechAccount({ prefix: '', number: '1234567899', bankCode: '' })).toBe('');
  });
});

describe('isValidIban', () => {
  it('accepts both known IBANs and rejects one changed digit', () => {
    expect(isValidIban('CZ6508000000192000145399')).toBe(true);
    expect(isValidIban('CZ95 0100 0000 0012 3456 7899')).toBe(true);
    expect(isValidIban('CZ6508000000192000145398')).toBe(false);
    expect(isValidIban('CZ65')).toBe(false);
  });
});

describe('ibanToCzechAccount', () => {
  it.each([
    ['CZ65 0800 0000 1920 0014 5399', '19-2000145399/0800'],
    ['CZ9501000000001234567899', '1234567899/0100'],
  ])('gives the account of %s', (iban, account) => {
    expect(ibanToCzechAccount(iban)).toBe(account);
  });

  it.each([
    ['with wrong check digits', 'CZ6608000000192000145399'],
    ['of another country', 'DE89370400440532013000'],
    // Right by mod 97, but 1234567890 is no Czech account number.
    ['whose account number fails its own check', 'CZ4701000000001234567890'],
    // Right by mod 97 and by mod 11.
    ['whose account number is all zeros', 'CZ6108000000000000000000'],
  ])('refuses an IBAN %s', (_, iban) => {
    expect(ibanToCzechAccount(iban)).toBeNull();
  });
});
