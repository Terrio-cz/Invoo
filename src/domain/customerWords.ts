import { cellText } from './csvCell';
import { cutText } from './importedText';
import type { Party } from './invoice';

/** What a column of a customer list may hold. */
export type ColumnRole = keyof Party | 'person' | 'firstName' | 'surname' | 'houseNumber';

export interface ColumnWord {
  role: ColumnRole;
  /** The lower, the better the word fits the role. */
  rank: number;
}

// In order of preference, as `headingKey` writes them; Czech, Slovak and English.
const WORDS: Record<ColumnRole, readonly string[]> = {
  name: [
    'nazev',
    'nazov',
    'nazev firmy',
    'nazov firmy',
    'nazev spolecnosti',
    'obchodni firma',
    'obchodni jmeno',
    'obchodne meno',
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
  person: ['jmeno a prijmeni', 'prijmeni a jmeno', 'meno a priezvisko', 'full name', 'display name'],
  firstName: ['jmeno', 'meno', 'first name'],
  surname: ['prijmeni', 'priezvisko', 'surname', 'last name'],
  street: [
    'ulice',
    'ulica',
    'ulice a cislo',
    'ulica a cislo',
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
    // A Slovak list has both, and only this one holds the country prefix.
    'ic dph',
    'dic',
    'd i c',
    'danove identifikacni cislo',
    'dic odberatele',
    'dic zakaznika',
    'vat',
    'vat id',
    'vat no',
    'vat number',
    'tax id',
    'client vat no',
  ],
};

// A Map, not an object: a heading such as `__proto__` must find nothing.
const COLUMN_WORDS = new Map<string, ColumnWord>(
  (Object.keys(WORDS) as ColumnRole[]).flatMap((role) =>
    WORDS[role].map((word, rank) => [word, { role, rank }] as const),
  ),
);

// Words a customer may be called or a column of kinds may hold ("Odběratel", "Dodavatel", "Obec").
const KIND_WORDS = new Set([
  'firma',
  'obec',
  'spolecnost',
  'odberatel',
  'zakaznik',
  'klient',
  'partner',
  'obchodni partner',
  'subjekt',
  'company',
  'organization',
  'organisation',
  'customer',
  'client',
  'name',
]);

const KEY_TEXT = 100;

/** "Název (povinné)" → "nazev", "I.Č.O." → "i c o". */
export function headingKey(cell: string): string {
  return cutText(cellText(cell), KEY_TEXT)
    .replace(/\([^)]*\)/g, ' ')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function columnWord(key: string): ColumnWord | undefined {
  return COLUMN_WORDS.get(key);
}

export function isKindWord(key: string): boolean {
  return KIND_WORDS.has(key);
}
