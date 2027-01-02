import { describe, expect, it } from 'vitest';
import { maySave, partsText, typedParts } from './accountEntry';

const parts = (accountPrefix: string, accountNumber: string, bankCode: string) => ({
  accountPrefix,
  accountNumber,
  bankCode,
});
const STORED = parts('19', '2000145399', '0800');

describe('typedParts', () => {
  it.each([
    ['zeros before the prefix', '000019-2000145399/0800', parts('000019', '2000145399', '0800')],
    ['a bank that is not in the list', '2000145399/9999', parts('', '2000145399', '9999')],
    ['no bank', '2000145399', parts('', '2000145399', '')],
    ['a prefix only', '19-', parts('19', '', '')],
  ])('gives a stored account with %s back unchanged for its own text', (_, text, stored) => {
    expect(partsText(stored)).toBe(text);
    expect(typedParts(text, stored)).toEqual(stored);
  });

  it('splits a readable account into the stored parts', () => {
    expect(typedParts('CZ65 0800 0000 1920 0014 5399', parts('', '', ''))).toEqual(STORED);
  });

  it('keeps an unreadable text whole, away from the prefix and the bank', () => {
    expect(typedParts('19 2000145399/0800', STORED)).toEqual(parts('', '19 2000145399/0800', ''));
  });

  it('empties the account for a blank text', () => {
    expect(typedParts('  ', STORED)).toEqual(parts('', '', ''));
  });
});

describe('maySave', () => {
  it.each([
    ['refuses a changed account that fails its check', false, parts('', '2000145398/0800', ''), STORED],
    ['refuses a number whose bank is missing', false, parts('', '2000145399', ''), STORED],
    ['lets an unreadable account stored earlier stay', true, parts('', '2000145398', '0800'), null],
    ['lets the account be removed', true, parts('', '', ''), STORED],
    ['takes another valid account', true, parts('', '1234567899', '0100'), STORED],
  ])('%s', (_, allowed, typed, stored) => {
    expect(maySave(typed, stored ?? typed)).toBe(allowed);
  });
});
