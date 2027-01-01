import { splitZipCity } from '../czech/czechAddress';
import type { Party } from './invoice';

export type CustomerAddress = Pick<Party, 'street' | 'city' | 'zip'>;

const ZIP_LABEL = /^(?:PS[ČC][\s:]*|CZ[-\s]*)(?=\d{3} ?\d{2}(?!\d))/iu;
const ZIP_IN_STREET = /^(.*?[^\s,;])[\s,;]+(?:PS[ČC][\s:]*|CZ[-\s]*)?(\d{3} ?\d{2})[\s,;]+(\p{L}.*)$/iu;

/** "11000", "11000.0" and "CZ-110 00" → "110 00"; anything else is no Czech PSČ and stays as it is. */
function formatZip(text: string): string {
  const match = /^(\d{3}) ?(\d{2})(?:[.,]0+)?$/.exec(text.replace(ZIP_LABEL, ''));
  return match ? `${match[1]} ${match[2]}` : text;
}

/**
 * Takes the PSČ, and with it the town, out of the column they share with another detail. A PSČ with a column of its own
 * is taken out only when it is the same one. Expects clean texts within the length limit.
 */
export function splitAddress(address: CustomerAddress): CustomerAddress {
  const { street, city } = address;
  const zip = formatZip(address.zip);
  const isSame = (other: string) => other !== '' && (zip === '' || zip === other);
  if (city !== '') {
    const split = splitZipCity(city.replace(ZIP_LABEL, ''));
    return isSame(split.zip) ? { street, ...split } : { street, city, zip };
  }
  const [, before = '', digits = '', town = ''] = ZIP_IN_STREET.exec(street) ?? [];
  const streetZip = formatZip(digits);
  return isSame(streetZip) ? { street: before, city: town, zip: streetZip } : { street, city, zip };
}

/** Adds the house number of its own column unless the street has it; the 17 of "17. listopadu" is a part of the name. */
export function withHouseNumber(street: string, houseNumber: string): string {
  if (street === '' || houseNumber === '') return street || houseNumber;
  const number = (/\d.*/.exec(houseNumber)?.[0] ?? houseNumber).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const written = new RegExp(`(?<![\\p{L}\\p{N}])${number}(?![\\p{L}\\p{N}]|\\.\\s*\\p{L})`, 'iu');
  return written.test(street) ? street : `${street} ${houseNumber}`;
}
