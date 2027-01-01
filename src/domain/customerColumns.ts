import { cleanText, cutText } from './importedText';
import type { Party } from './invoice';

export type CustomerField = keyof Party;

/** Columns the user picked for the fields that were not recognised. */
export type ChosenColumns = Partial<Record<CustomerField, number>>;

export interface CustomerColumn {
  index: number;
  heading: string;
  /** The first value of the column. */
  sample: string;
}

export interface CustomerTable {
  hasHeading: boolean;
  columns: CustomerColumn[];
  /** In order of preference, the first one filled in names the customer; a first name and a surname are one entry. */
  nameColumns: number[][];
  houseNumber: number | null;
  found: ReadonlyMap<CustomerField, number>;
  missing: CustomerField[];
  unused: CustomerColumn[];
  body: readonly (readonly string[])[];
  /** Where the body starts in the file, counted from 1. */
  firstRow: number;
}

export const CUSTOMER_LIMITS = { maxRows: 20_000, maxColumns: 200, maxCell: 10_000 } as const;

const FIELDS: readonly CustomerField[] = ['name', 'street', 'city', 'zip', 'ico', 'dic'];

type Role = CustomerField | 'person' | 'firstName' | 'surname' | 'houseNumber';

// In order of preference, as `headingKey` writes them.
const WORDS: Record<Role, readonly string[]> = {
  name: [
    'nazev',
    'nazev firmy',
    'nazev spolecnosti',
    'obchodni firma',
    'obchodni jmeno',
    'obchodni nazev',
    'firma',
    'jmeno firmy',
    'spolecnost',
    'odberatel',
    'nazev odberatele',
    'jmeno odberatele',
    'zakaznik',
    'nazev zakaznika',
    'jmeno zakaznika',
    'klient',
    'nazev klienta',
    'partner',
    'obchodni partner',
    'subjekt',
    'company',
    'company name',
    'organization',
    'organization name',
    'organisation',
    'customer',
    'customer name',
    'client',
    'client name',
    'business name',
    'name',
  ],
  person: ['jmeno a prijmeni', 'prijmeni a jmeno', 'full name', 'display name'],
  firstName: ['jmeno', 'first name'],
  surname: ['prijmeni', 'surname', 'last name'],
  street: [
    'ulice',
    'ulice a cislo',
    'ulice a cislo popisne',
    'ulice a c p',
    'ulice c p',
    'ulice cislo',
    'street',
    'street address',
    'fakturacni ulice',
    'billing street',
    'client street',
    'adresa',
    'fakturacni adresa',
    'sidlo',
    'address',
    'address line 1',
    'billing address',
  ],
  houseNumber: ['cislo popisne', 'c p', 'cp', 'cislo domu', 'house number'],
  city: [
    'mesto',
    'obec',
    'mesto obec',
    'psc a mesto',
    'psc mesto',
    'misto',
    'city',
    'town',
    'fakturacni mesto',
    'billing city',
    'client city',
  ],
  zip: [
    'psc',
    'postovni smerovaci cislo',
    'zip',
    'zip code',
    'postal code',
    'postcode',
    'fakturacni psc',
    'billing zip',
    'client zip',
  ],
  ico: [
    'ico',
    'ic',
    'i c o',
    'i c',
    'identifikacni cislo',
    'ico odberatele',
    'ico zakaznika',
    'registration no',
    'registration number',
    'company id',
    'company number',
    'client registration no',
  ],
  dic: [
    'dic',
    'd i c',
    'danove identifikacni cislo',
    'dic odberatele',
    'dic zakaznika',
    'ic dph',
    'vat',
    'vat id',
    'vat no',
    'vat number',
    'tax id',
    'client vat no',
  ],
};

// A Map, not an object: a heading such as `__proto__` must find nothing.
const ROLES = new Map(
  (Object.keys(WORDS) as Role[]).flatMap((role) => WORDS[role].map((word, rank) => [word, { role, rank }] as const)),
);

const SHOWN_TEXT = 40;
const KEY_TEXT = 100;

const shown = (text: string) => cutText(cleanText(text), SHOWN_TEXT);

/** "Název (povinné)" → "nazev", "I.Č.O." → "i c o". */
function headingKey(text: string): string {
  return cutText(cleanText(text), KEY_TEXT)
    .replace(/\([^)]*\)/g, ' ')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** The first value of each column, '' for a column without any. */
function firstValues(rows: readonly (readonly string[])[]): string[] {
  const values: string[] = [];
  for (const row of rows) {
    row.forEach((cell, index) => {
      if (!values[index]) values[index] = cell === '' ? '' : cleanText(cell);
    });
  }
  return values;
}

/**
 * A first row with an unknown heading. It has to differ from the rows below in every way a heading does: taking a
 * customer for a heading would lose them, the other mistake only shows one more row in the preview.
 */
function looksLikeHeading(first: readonly string[], values: readonly string[], body: CustomerTable['body']): boolean {
  const cells = first.map(cleanText);
  if (cells.filter((cell) => cell !== '').length < 2 || cells.some((cell) => /\d/.test(cell))) return false;
  if (values.some((value, index) => value !== '' && !cells[index])) return false;
  return body.some((row) => row.some((cell) => /\d/.test(cell)));
}

/** The best column of each role: the preferred word, then the leftmost column. */
function bestColumns(keys: readonly string[]): Map<Role, number> {
  const best = new Map<Role, { index: number; rank: number }>();
  keys.forEach((key, index) => {
    const word = ROLES.get(key);
    if (!word) return;
    const current = best.get(word.role);
    if (!current || word.rank < current.rank) best.set(word.role, { index, rank: word.rank });
  });
  return new Map([...best].map(([role, { index }]) => [role, index]));
}

/** What the columns of a customer list mean. Throws the Czech reason when the file is not one. */
export function recogniseCustomerColumns(table: readonly (readonly string[])[]): CustomerTable {
  const start = table.findIndex((row) => row.some((cell) => cleanText(cell) !== ''));
  const first = table[start] ?? [];
  const keys = first.map(headingKey);
  if (keys.includes('client name') && keys.includes('your name')) {
    throw new Error(
      'Tohle je export faktur z Fakturoidu. Vyber ho v kartě Import z Fakturoidu, odběratele přidá taky.',
    );
  }

  const below = table.slice(start + 1);
  const valuesBelow = firstValues(below);
  const hasHeading = keys.some((key) => ROLES.has(key)) || looksLikeHeading(first, valuesBelow, below);
  const values = hasHeading ? valuesBelow : firstValues([first, ...below]);
  if (!values.some((value) => value !== '')) {
    throw new Error('V souboru není žádný odběratel. Zkontroluj, že vybíráš správný soubor.');
  }

  const width = hasHeading ? first.length : Math.max(first.length, valuesBelow.length);
  const columns = Array.from({ length: width }, (_, index) => ({
    index,
    heading: hasHeading ? shown(first[index] ?? '') : '',
    sample: shown(values[index] ?? ''),
  }));

  const best = bestColumns(hasHeading ? keys : []);
  const entry = (...roles: Role[]) => roles.flatMap((role) => best.get(role) ?? []);
  const nameColumns = [entry('name'), entry('person'), entry('firstName', 'surname')].filter(
    ({ length }) => length > 0,
  );
  const found = new Map<CustomerField, number>();
  for (const field of FIELDS) {
    const index = field === 'name' ? nameColumns[0]?.[0] : best.get(field);
    if (index !== undefined) found.set(field, index);
  }
  const used = new Set(best.values());

  return {
    hasHeading,
    columns,
    nameColumns,
    houseNumber: best.get('houseNumber') ?? null,
    found,
    missing: FIELDS.filter((field) => !found.has(field)),
    unused: columns.filter(({ index, heading, sample }) => !used.has(index) && (heading !== '' || sample !== '')),
    body: hasHeading ? below : [first, ...below],
    firstRow: start + (hasHeading ? 2 : 1),
  };
}
