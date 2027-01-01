import { cellText, isFilled } from './csvCell';
import { splitAddress, withHouseNumber } from './customerAddress';
import type { ChosenColumns, CustomerField, CustomerTable } from './customerColumns';
import { importedDic, importedIco, type IdRemark, type ImportedId } from './importedIds';
import type { Party } from './invoice';
import { LIMITS } from './limits';

export type RowRemark = 'zerosAdded' | 'icoUnreadable' | 'icoInvalid' | 'dicInvalid';
export type RowSkip = 'aboveHeading' | 'noName' | 'broken' | 'tooLong';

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

const NO_DIC: ImportedId = { value: '', remark: null };

// Enough to find the row by.
const LABEL_CELLS = 4;

const tooLong = (values: readonly string[]) => values.some((value) => value.length > LIMITS.text);

const filledTexts = (cells: readonly string[]) => cells.filter(isFilled).slice(0, LABEL_CELLS).map(cellText);

/** The customers of the table, and the rows that hold none. A chosen column wins over a recognised one. */
export function readCustomers(table: CustomerTable, chosen: ChosenColumns): ReadCustomers {
  const nameColumns = chosen.name === undefined ? table.nameColumns : [[chosen.name]];
  const dicColumns = chosen.dic === undefined ? table.dicColumns : [chosen.dic];

  const customers: ReadCustomer[] = [];
  const skipped = table.aboveHeading.map((label): ReadCustomers['skipped'][number] => ({
    reason: 'aboveHeading',
    label,
  }));
  for (const row of table.body) {
    const at = (index: number | null | undefined) => cellText(row[index ?? -1] ?? '');
    const read = (field: CustomerField) => at(chosen[field] ?? table.found.get(field));
    const nameOf = (columns: readonly number[]) =>
      columns
        .map(at)
        .filter((text) => text !== '')
        .join(' ');
    const name = nameColumns.map(nameOf).find((text) => text !== '') ?? '';
    const skip = (reason: RowSkip) => {
      const texts = filledTexts(row).filter((text) => text !== '');
      if (texts.length > 0) skipped.push({ reason, label: name || `řádek s údaji ${texts.join(', ')}` });
    };

    if (row.length > table.columns.length) {
      skip('broken');
      continue;
    }
    if (name === '') {
      skip('noName');
      continue;
    }
    const written = { street: read('street'), city: read('city'), zip: read('zip') };
    const houseNumber = at(table.houseNumber);
    const icoText = read('ico');
    const dicTexts = dicColumns.map(at);
    if (tooLong([name, ...Object.values(written), houseNumber, icoText, ...dicTexts])) {
      skip('tooLong');
      continue;
    }

    const address = splitAddress(written);
    const ico = importedIco(icoText);
    // Not the first text: "-" in the IČ DPH of a customer who pays no VAT must not hide their DIČ.
    const dic = dicTexts.map((text) => importedDic(text, ico.value)).find(({ value }) => value !== '') ?? NO_DIC;
    const street = withHouseNumber(address.street, houseNumber);
    const party: Party = { ...address, name, street, ico: ico.value, dic: dic.value };
    if (tooLong(Object.values(party))) {
      skip('tooLong');
      continue;
    }
    const remarks: RowRemark[] = [];
    if (ico.remark) remarks.push(ICO_REMARKS[ico.remark]);
    if (dic.remark) remarks.push('dicInvalid');
    customers.push({ party, remarks });
  }
  return { customers, skipped };
}
