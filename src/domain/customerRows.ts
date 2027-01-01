import { splitZipCity } from '../czech/czechAddress';
import type { ChosenColumns, CustomerField, CustomerTable } from './customerColumns';
import { importedDic, importedIco, type IdRemark } from './importedIds';
import { cleanText } from './importedText';
import type { Party } from './invoice';
import { LIMITS } from './limits';

export type RowRemark = 'zerosAdded' | 'icoUnreadable' | 'icoInvalid' | 'dicInvalid';
export type RowSkip = 'noName' | 'broken' | 'tooLong';

export interface ReadCustomer {
  party: Party;
  remarks: RowRemark[];
}

export interface ReadCustomers {
  customers: ReadCustomer[];
  skipped: { reason: RowSkip; label: string }[];
}

const ICO_REMARKS: Record<IdRemark, RowRemark> = {
  zerosAdded: 'zerosAdded',
  unreadable: 'icoUnreadable',
  invalid: 'icoInvalid',
};

const tooLong = (values: readonly string[]) => values.some((value) => value.length > LIMITS.text);

const joined = (parts: readonly string[], separator: string) => parts.filter((part) => part !== '').join(separator);

/** "11000" and "11000.0" → "110 00"; anything else is no Czech PSČ and stays as it is. */
function formatZip(text: string): string {
  const match = /^(\d{3})(\d{2})(?:[.,]0+)?$/.exec(text.replace(/\s/g, ''));
  return match ? `${match[1]} ${match[2]}` : text;
}

type Address = Pick<Party, 'street' | 'city' | 'zip'>;

/** Takes a PSČ and a town out of the column they share with another detail; expects texts within the length limit. */
function splitAddress({ street, city, zip }: Address): Address {
  if (zip !== '') return { street, city, zip: formatZip(zip) };
  if (city !== '') return { street, ...splitZipCity(city) };
  const match = /^(.*?[^\s,;])[\s,;]+(\d{3} ?\d{2})[\s,;]+(\p{L}.*)$/u.exec(street);
  if (!match) return { street, city, zip };
  return { street: match[1] ?? '', city: match[3] ?? '', zip: formatZip(match[2] ?? '') };
}

/** Adds the house number of its own column, unless the street has one; "17. listopadu" is a name, not a number. */
function withHouseNumber(street: string, houseNumber: string): string {
  return /\d(?![\d.])/.test(street) ? street : joined([street, houseNumber], ' ');
}

/** The customers of the table, and the rows that hold none. `chosen` counts only for fields not recognised. */
export function readCustomers(table: CustomerTable, chosen: ChosenColumns): ReadCustomers {
  const columnOf = (field: CustomerField) => (table.missing.includes(field) ? chosen[field] : table.found.get(field));
  const nameColumn = columnOf('name');
  const nameColumns = table.nameColumns.length > 0 || nameColumn === undefined ? table.nameColumns : [[nameColumn]];
  const width = table.columns.length;

  const customers: ReadCustomer[] = [];
  const skipped: ReadCustomers['skipped'] = [];
  table.body.forEach((row, rowIndex) => {
    // Most cells of a wide sheet are empty, cleaning those too would take seconds.
    const cleaned = row.map((cell) => (cell === '' ? '' : cleanText(cell)));
    if (cleaned.every((cell) => cell === '')) return;
    // An unquoted "Ukázka, s.r.o." in a list of names alone.
    const cells = width === 1 ? [joined(cleaned, ', ')] : cleaned;

    const at = (index: number | null | undefined) => cells[index ?? -1] ?? '';
    const read = (field: CustomerField) => at(columnOf(field));
    const name = nameColumns.map((entry) => joined(entry.map(at), ' ')).find((text) => text !== '') ?? '';
    const skip = (reason: RowSkip) => {
      skipped.push({ reason, label: name || `řádek ${table.firstRow + rowIndex}` });
    };

    if (cells.slice(width).some((cell) => cell !== '')) return skip('broken');
    if (name === '') return skip('noName');
    const texts = { street: read('street'), city: read('city'), zip: read('zip') };
    const houseNumber = at(table.houseNumber);
    if (tooLong([name, ...Object.values(texts), houseNumber, read('ico'), read('dic')])) return skip('tooLong');

    const address = splitAddress(texts);
    const ico = importedIco(read('ico'));
    const dic = importedDic(read('dic'), ico.value);
    const party: Party = {
      ...address,
      name,
      street: withHouseNumber(address.street, houseNumber),
      ico: ico.value,
      dic: dic.value,
    };
    if (tooLong(Object.values(party))) return skip('tooLong');
    const remarks: RowRemark[] = [];
    if (ico.remark) remarks.push(ICO_REMARKS[ico.remark]);
    if (dic.remark) remarks.push('dicInvalid');
    customers.push({ party, remarks });
  });
  return { customers, skipped };
}
