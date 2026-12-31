import { afterEach, describe, expect, it, vi } from 'vitest';
import { FAKTUROID_HEADER, fakturoidTable } from '../test/fakturoidFixture';
import { readFakturoidExport } from './fakturoidExport';

const NOT_FAKTUROID = 'Tohle není export faktur z Fakturoidu.';

const without = (...names: string[]) => {
  const kept = FAKTUROID_HEADER.map((name) => !names.includes(name));
  return fakturoidTable({}).map((cells) => cells.filter((_, index) => kept[index]));
};

afterEach(() => vi.restoreAllMocks());

describe('readFakturoidExport', () => {
  it('reads by column name when the columns come in another order', () => {
    const table = fakturoidTable({ Number: '2026-09-007' }).map((cells) => [...cells].reverse());
    expect(readFakturoidExport(table)[0]?.read('number')).toBe('2026-09-007');
  });

  it('names what is missing when the export only lost some columns', () => {
    expect(() => readFakturoidExport(without('Number', 'Total'))).toThrow(
      `${NOT_FAKTUROID} Stáhni si ve Fakturoidu export faktur a vyber stažený soubor. (V souboru chybí „number“, „total“.)`,
    );
  });

  it('says nothing about missing names for a file that is something else', () => {
    expect(() =>
      readFakturoidExport([
        ['Datum', 'Total'],
        ['1', '2'],
      ]),
    ).toThrow(
      /^Tohle není export faktur z Fakturoidu\. Stáhni si ve Fakturoidu export faktur a vyber stažený soubor\.$/,
    );
  });

  it('cleans a cell only once however often it is read', () => {
    const [row] = readFakturoidExport(fakturoidTable({ Subject: 'Vývoj  webu' }));
    row?.read('subject');
    const normalize = vi.spyOn(String.prototype, 'normalize');
    expect(row?.read('subject')).toBe('Vývoj webu');
    expect(normalize).not.toHaveBeenCalled();
  });

  it('reads an export without the optional columns', () => {
    const [row] = readFakturoidExport(without('Due', 'Related', 'Payment method human'));
    expect(row?.read('payment method human')).toBe('');
  });

  it('refuses a file with an amount column twice', () => {
    const table = fakturoidTable({}).map((cells, index) => [...cells, index === 0 ? ' TOTAL ' : '1,00']);
    expect(() => readFakturoidExport(table)).toThrow('(V souboru je dvakrát „total“.)');
  });

  it.each(['__proto__', 'constructor'])('treats a column named %s as any unknown one', (name) => {
    const table = fakturoidTable({}).map((cells, index) => [...cells, index === 0 ? name : 'x']);
    expect(readFakturoidExport(table)[0]?.read('number')).toBe('2026-09-001');
    expect(() => readFakturoidExport([[name], ['x']])).toThrow(NOT_FAKTUROID);
  });

  it('marks a row whose cells do not match the heading', () => {
    const [head = [], first = []] = fakturoidTable({});
    expect(readFakturoidExport([head, first, first.slice(1)]).map(({ line, whole }) => [line, whole])).toEqual([
      [2, true],
      [3, false],
    ]);
  });

  it('refuses an export without a single invoice', () => {
    expect(() => readFakturoidExport(fakturoidTable())).toThrow('V souboru není žádná faktura.');
  });
});
