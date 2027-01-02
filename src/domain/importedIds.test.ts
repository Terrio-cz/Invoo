import { describe, expect, it } from 'vitest';
import { importedDic, importedIco, type IdRemark } from './importedIds';

describe('importedIco', () => {
  it.each<[string, string, IdRemark | null]>([
    ['900 000 05', '90000005', null],
    ['90000005.0', '90000005', null],
    ['90000005,00', '90000005', null],
    ['9,0000005E+07', '90000005', null],
    ['9999990', '09999990', 'zerosAdded'],
    ['1121', '00001121', 'zerosAdded'],
    ['205', '00000205', 'zerosAdded'],
    ['9,00E+07', '', 'unreadable'],
    ['9E+07', '', 'unreadable'],
    ['########', '', 'unreadable'],
    ['12345678', '12345678', 'invalid'],
    ['1234567', '1234567', 'invalid'],
    ['123', '123', 'invalid'],
    ['HRB 123', 'HRB 123', 'invalid'],
    ['00000000', '', null],
    ['0', '', null],
    ['1', '', null],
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
    ['DIČ: CZ90000005', 'CZ90000005', null],
    ['DIC CZ90000005', 'CZ90000005', null],
    ['EL123456789', 'EL123456789', null],
    ['CHE-123.456.789', 'CHE-123.456.789', null],
    ['ATU12345678', 'ATU12345678', null],
    ['FRXX123456789', 'FRXX123456789', null],
    ['NL123456789B01', 'NL123456789B01', null],
    ['neni platce 1', 'neni platce 1', 'invalid'],
    ['platce 2024', 'platce 2024', 'invalid'],
    ['bez DIC 1', 'bez DIC 1', 'invalid'],
    ['US123456789', 'US123456789', 'invalid'],
    ['####', '####', 'invalid'],
    ['SK2020202020', 'SK2020202020', null],
    ['neplátce', '', null],
    ['CZ123', 'CZ123', 'invalid'],
    ['90000013', '90000013', 'invalid'],
  ])('reads %j of the customer with IČO 90000005', (text, value, remark) => {
    expect(importedDic(text, '90000005')).toEqual({ value, remark });
  });

  it('makes no DIČ of an invalid IČO', () => {
    expect(importedDic('12345678', '12345678')).toEqual({ value: '12345678', remark: 'invalid' });
  });
});
