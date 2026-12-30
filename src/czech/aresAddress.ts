import type { JsonRecord } from '../storage/untrustedJson';
import { aresNumber, aresText } from './aresFields';
import { splitZipCity } from './czechAddress';

export interface AresAddress {
  street: string;
  zip: string;
  city: string;
}

// The value of `typCisloDomovni` for a building with a registration number (č.ev.) instead of a house number (č.p.).
const REGISTRATION_NUMBER = '2';

function houseNumber(sidlo: JsonRecord): string {
  const house = aresNumber(sidlo, 'cisloDomovni');
  if (!house) return aresText(sidlo, 'cisloDoAdresy');
  const orientation = aresNumber(sidlo, 'cisloOrientacni');
  return orientation ? `${house}/${orientation}${aresText(sidlo, 'cisloOrientacniPismeno')}` : house;
}

function streetLine(sidlo: JsonRecord, town: string, foreign: boolean): string {
  const street = aresText(sidlo, 'nazevUlice');
  const number = houseNumber(sidlo);
  if (!number) return street;
  const registration = aresNumber(sidlo, 'typCisloDomovni') === REGISTRATION_NUMBER;
  // č.p. and č.ev. exist only in Czech addresses; in a street, č.p. is left out.
  const prefix = foreign ? '' : registration ? 'č.ev. ' : 'č.p. ';
  if (street) return `${street} ${registration ? prefix : ''}${number}`;
  const part = aresText(sidlo, 'nazevCastiObce');
  const numbered = `${prefix}${number}`;
  return part && part !== town ? `${part} ${numbered}` : numbered;
}

const spacedZip = (zip: string) => zip.replace(/^(\d{3})\s?(\d{2})$/, '$1 $2');

/** "č.p. 118, 252 41 Obec" is split before the PSČ; without one, or abroad, the whole text stays in the street. */
function parseTextAddress(text: string, foreign: boolean): AresAddress {
  const address = text.replace(/,\s*Česká republika$/i, '');
  const match = foreign ? null : /^(?:(.*),\s*)?(\d{3}\s?\d{2}\s.+)$/.exec(address);
  if (!match) return { street: address, zip: '', city: '' };
  return { street: match[1] ?? '', ...splitZipCity(match[2] ?? '') };
}

const filledParts = (address: AresAddress) => Object.values(address).filter((part) => part !== '').length;

/** The registered address in invoice form; throws when a field it uses has an unexpected type. */
export function parseAresAddress(sidlo: JsonRecord): AresAddress {
  const country = aresText(sidlo, 'kodStatu');
  const foreign = country !== '' && country !== 'CZ';
  const town = aresText(sidlo, 'nazevObce');
  const zip = aresNumber(sidlo, 'psc') || aresText(sidlo, 'pscTxt');
  const city = aresText(sidlo, 'nazevMestskehoObvodu') || town;
  const address: AresAddress = {
    street: streetLine(sidlo, town, foreign),
    zip: foreign ? zip : spacedZip(zip),
    city: foreign && city ? `${city}, ${aresText(sidlo, 'nazevStatu') || country}` : city,
  };
  if (town && houseNumber(sidlo)) return address;
  // Incomplete: the text may say more. One that could not be split would only put the town in the street field.
  const fromText = parseTextAddress(aresText(sidlo, 'textovaAdresa'), foreign);
  const known = filledParts(address);
  const textIsBetter = fromText.city ? filledParts(fromText) >= known : known === 0;
  return textIsBetter ? fromText : address;
}
