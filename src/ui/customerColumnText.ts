import {
  CUSTOMER_FIELDS,
  type CustomerColumn,
  type CustomerField,
  type CustomerTable,
} from '../domain/customerColumns';

export const FIELD_LABEL: Record<CustomerField, string> = {
  name: 'Název odběratele',
  street: 'Ulice a číslo',
  city: 'Město',
  zip: 'PSČ',
  ico: 'IČO',
  dic: 'DIČ',
};

/** "Firma (např. Ukázka s.r.o.)", without a heading "Sloupec 1 (např. Ukázka s.r.o.)". */
export function columnOption({ index, heading, sample }: CustomerColumn): string {
  const title = heading || `Sloupec ${index + 1}`;
  return sample ? `${title} (např. ${sample})` : title;
}

/** Where the details are read from: "Název odběratele: sloupec Firma". Not the fields of the selects that show it. */
export function usedColumns(table: CustomerTable, shown: readonly CustomerField[]): string[] {
  const line = (label: string, indexes: readonly number[]) =>
    indexes.length > 0
      ? [`${label}: ${indexes.map((index) => `sloupec ${table.columns[index]?.heading || index + 1}`).join(', ')}`]
      : [];
  const indexesOf = (field: CustomerField): readonly number[] => {
    if (field === 'name') return table.nameColumns.flat();
    if (field === 'dic') return table.dicColumns;
    const index = table.found.get(field);
    return index === undefined ? [] : [index];
  };
  return [
    ...CUSTOMER_FIELDS.filter((field) => !shown.includes(field)).flatMap((field) =>
      line(FIELD_LABEL[field], indexesOf(field)),
    ),
    ...line('Číslo domu', table.houseNumber === null ? [] : [table.houseNumber]),
  ];
}
