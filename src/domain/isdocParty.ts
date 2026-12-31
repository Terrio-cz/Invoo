import { isValidIco } from '../czech/ico';
import type { Party, SupplierSnapshot } from './invoice';
import { element, type XmlElement } from './xml';

const COUNTRY_NAMES = { CZ: 'Česká republika', SK: 'Slovenská republika' };
type Country = keyof typeof COUNTRY_NAMES;

const HOUSE_NUMBER = /^([^,]*[^\s,]) (\d+\p{L}?(?:[/-]\d+\p{L}?)?)$/u;

const compact = (text: string) => text.replace(/\s/g, '').toUpperCase();

/** "Náměstí 28. října 5" → street and "5"; both joined with a space are always the typed text. */
function splitStreet(text: string): { street: string; building: string } {
  const street = text.trim();
  const match = HOUSE_NUMBER.exec(street);
  return match ? { street: match[1] ?? '', building: match[2] ?? '' } : { street, building: '' };
}

/**
 * Invoo stores no country. The DIČ says it; without one it takes both a valid IČO, which Slovak companies share, and a
 * PSČ of the Czech form, which Berlin and Paris share. Anything else stays unknown.
 */
function customerCountry({ dic, ico, zip }: Party): Country | null {
  const taxId = compact(dic);
  if (taxId.startsWith('CZ')) return 'CZ';
  if (taxId.startsWith('SK')) return 'SK';
  return taxId === '' && isValidIco(ico) && /^[1-7]\d{4}$/.test(compact(zip)) ? 'CZ' : null;
}

function partyElement(party: Party, country: Country | null, details: (XmlElement | null)[]): XmlElement {
  const { street, building } = splitStreet(party.street);
  return element('Party', [
    element('PartyIdentification', [element('ID', compact(party.ico))]),
    element('PartyName', [element('Name', party.name.trim())]),
    element('PostalAddress', [
      element('StreetName', street),
      element('BuildingNumber', building),
      element('CityName', party.city.trim()),
      element('PostalZone', party.zip.trim()),
      element('Country', [
        element('IdentificationCode', country ?? ''),
        element('Name', country ? COUNTRY_NAMES[country] : ''),
      ]),
    ]),
    ...details,
  ]);
}

function taxScheme(dic: string): XmlElement | null {
  const companyId = compact(dic);
  if (companyId === '') return null;
  return element('PartyTaxScheme', [element('CompanyID', companyId), element('TaxScheme', 'VAT')]);
}

export function supplierParty({ party, vatPayer, registryNote, email }: SupplierSnapshot): XmlElement {
  const register = registryNote.trim();
  const mail = email.trim();
  return partyElement(party, 'CZ', [
    // The paper of a non-payer shows no DIČ either.
    vatPayer ? taxScheme(party.dic) : null,
    register ? element('RegisterIdentification', [element('Preformatted', register)]) : null,
    mail ? element('Contact', [element('ElectronicMail', mail)]) : null,
  ]);
}

export function customerParty(customer: Party): XmlElement {
  return partyElement(customer, customerCountry(customer), [taxScheme(customer.dic)]);
}
