import { describe, expect, it } from 'vitest';
import { importedDic, importedIco, type IdRemark } from './importedIds';

describe('importedIco', () => {
  it.each<[string, string, IdRemark | null]>([
    ['900 000 05', '90000005', null],
    ['90000005.0', '90000005', null],
    ['90000005,00', '90000005', null],
    ['9,0000005E+07', '90000005', null],
    ['="00001121"', '00001121', null],
    ['9999990', '09999990', 'zerosAdded'],
    ['1121', '00001121', 'zerosAdded'],
    ['9,00E+07', '', 'unreadable'],
    ['9E+07', '', 'unreadable'],
    ['12345678', '12345678', 'invalid'],
    ['1234567', '1234567', 'invalid'],
    ['HRB 12345', 'HRB 12345', 'invalid'],
    ['00000000', '', null],
    ['0', '', null],
    ['-', '', null],
    ['nemá', '', null],
    ['', '', null],
  ])('reads %j', (text, value, remark) => {
    expect(importedIco(text)).toEqual({ value, remark });
  });
});

describe('importedDic', () => {
  it.each<[string, string, IdRemark | null]>([
    ['cz 90000005', 'CZ90000005', null],
    ['90000005', 'CZ90000005', null],
    ['="CZ90000005"', 'CZ90000005', null],
    ['SK2020202020', 'SK2020202020', null],
    ['neplátce', '', null],
    ['CZ123', 'CZ123', 'invalid'],
    ['90000013', '90000013', 'invalid'],
  ])('reads %j of the customer with IČO 90000005', (text, value, remark) => {
    expect(importedDic(text, '90000005')).toEqual({ value, remark });
  });
});
