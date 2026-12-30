import type { JsonRecord } from '../storage/untrustedJson';
import { aresAddressText, aresNumber } from './aresFields';
import { splitZipCity } from './czechAddress';

export interface AresAddress {
  street: string;
  zip: string;
  city: string;
  /** True when `street` is free text that was not split (the address supplement or the text address) and may hold the town too. */
  unsplit: boolean;
}

// The value of `typCisloDomovni` for a building with a registration number (č.ev.) instead of a house number (č.p.).
const REGISTRATION_NUMBER = '2';

function orientationNumber(sidlo: JsonRecord): string {
  const orientation = aresNumber(sidlo, 'cisloOrientacni');
  return orientation && `${orientation}${aresAddressText(sidlo, 'cisloOrientacniPismeno')}`;
}

function buildingNumber(sidlo: JsonRecord): string {
  const house = aresNumber(sidlo, 'cisloDomovni');
  const orientation = orientationNumber(sidlo);
  if (!house) return aresAddressText(sidlo, 'cisloDoAdresy') || orientation;
  return orientation ? `${house}/${orientation}` : house;
}

function streetLine(sidlo: JsonRecord, town: string, foreign: boolean): string {
  const street = aresAddressText(sidlo, 'nazevUlice');
  const number = buildingNumber(sidlo);
  if (!number) return street;
  const orientationAlone = !aresNumber(sidlo, 'cisloDomovni') && !aresAddressText(sidlo, 'cisloDoAdresy');
  const registration = aresNumber(sidlo, 'typCisloDomovni') === REGISTRATION_NUMBER;
  // č.p. and č.ev. exist only in Czech addresses and an orientation number alone is neither; in a street, č.p. is left out.
  const prefix = foreign || orientationAlone ? '' : registration ? 'č.ev. ' : 'č.p. ';
  if (street) return `${street} ${registration ? prefix : ''}${number}`;
  const part = aresAddressText(sidlo, 'nazevCastiObce');
  const numbered = `${prefix}${number}`;
  return part && part !== town ? `${part} ${numbered}` : numbered;
}

const spacedZip = (zip: string) => zip.replace(/^(\d{3})\s?(\d{2})$/, '$1 $2');

/**
 * "č.p. 118, 252 41 Obec" is split before the PSČ. A text in another order is not split, because the place of the town
 * in it is not reliable: it stays whole in the street, less a trailing ", PSČ 25241". Abroad nothing is taken out.
 */
function parseTextAddress(text: string, foreign: boolean): AresAddress {
  const address = text.replace(/,\s*Česká republika$/i, '');
  const whole = { street: address, zip: '', city: '', unsplit: true };
  if (foreign) return whole;
  const split = /^(?:(.*),\s*)?(\d{3}\s?\d{2}\s.+)$/.exec(address);
  if (split) return { street: split[1] ?? '', ...splitZipCity(split[2] ?? ''), unsplit: false };
  const tagged = /^(?:(.*),\s*)?PSČ\s?(\d{3})\s?(\d{2})$/.exec(address);
  return tagged ? { ...whole, street: tagged[1] ?? '', zip: `${tagged[2]} ${tagged[3]}` } : whole;
}

const filledParts = ({ street, zip, city }: AresAddress) => [street, zip, city].filter(Boolean).length;

/** The registered address in invoice form; throws when a field it uses has an unexpected type. */
export function parseAresAddress(sidlo: JsonRecord): AresAddress {
  const country = aresAddressText(sidlo, 'kodStatu');
  const foreign = country !== '' && country !== 'CZ';
  const town = aresAddressText(sidlo, 'nazevObce');
  const zip = aresNumber(sidlo, 'psc') || aresAddressText(sidlo, 'pscTxt');
  const city = aresAddressText(sidlo, 'nazevMestskehoObvodu') || town;
  const street = streetLine(sidlo, town, foreign);
  // Free text, used only when neither a street nor a number is known.
  const supplement = street ? '' : aresAddressText(sidlo, 'doplnekAdresy');
  const address: AresAddress = {
    street: street || supplement,
    zip: foreign ? zip : spacedZip(zip),
    city: foreign && city ? `${city}, ${aresAddressText(sidlo, 'nazevStatu') || country}` : city,
    unsplit: supplement !== '',
  };
  if (town && buildingNumber(sidlo)) return address;
  // Incomplete: the text may say more.
  const text = parseTextAddress(aresAddressText(sidlo, 'textovaAdresa'), foreign);
  if (!text.unsplit) return filledParts(text) >= filledParts(address) ? text : address;
  // The town is never read from a text that could not be split: the town and PSČ of the fields stay, and the text
  // only fills in a street that the fields lack.
  const known = { ...address, zip: address.zip || text.zip };
  const repeatsTown = text.street === town || text.street === city;
  if (address.street || !text.street || repeatsTown) return known;
  return { ...known, street: text.street, unsplit: true };
}
