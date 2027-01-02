import type { ChosenColumns, CustomerColumn, CustomerField, CustomerTable } from '../domain/customerColumns';

export const FIELD_LABEL: Record<CustomerField, string> = {
  name: 'Název odběratele',
  street: 'Ulice a číslo',
  city: 'Město',
  zip: 'PSČ',
  ico: 'IČO',
  dic: 'DIČ',
};

const FIELDS = Object.keys(FIELD_LABEL) as CustomerField[];

/** "Firma (např. Ukázka s.r.o.)", without a heading "Sloupec 1 (např. Ukázka s.r.o.)". */
export function columnOption({ index, heading, sample }: CustomerColumn): string {
  const title = heading || `Sloupec ${index + 1}`;
  return sample ? `${title} (např. ${sample})` : title;
}

/** The columns no field reads, neither recognised nor chosen. */
export function freeColumns(table: CustomerTable, chosen: ChosenColumns): CustomerColumn[] {
  const taken = new Set(Object.values(chosen));
  return table.unused.filter(({ index }) => !taken.has(index));
}

/** Where each field is read from: "Název odběratele: sloupec Firma". */
export function usedColumns(table: CustomerTable, chosen: ChosenColumns): string[] {
  const indexesOf = (field: CustomerField): readonly number[] => {
    const own = chosen[field];
    if (own !== undefined) return [own];
    if (field === 'name') return table.nameColumns.flat();
    if (field === 'dic') return table.dicColumns;
    const found = table.found.get(field);
    const houseNumber = field === 'street' && table.houseNumber !== null ? [table.houseNumber] : [];
    return [...(found === undefined ? [] : [found]), ...houseNumber];
  };
  return FIELDS.flatMap((field) => {
    const names = indexesOf(field).map((index) => `sloupec ${table.columns[index]?.heading || index + 1}`);
    return names.length > 0 ? [`${FIELD_LABEL[field]}: ${names.join(', ')}`] : [];
  });
}
