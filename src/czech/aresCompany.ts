import { isIsoDate } from '../domain/dates';
import type { Party } from '../domain/invoice';
import { LIMITS } from '../domain/limits';
import { isRecord, own, type JsonRecord } from '../storage/untrustedJson';
import { parseAresAddress } from './aresAddress';
import { aresText } from './aresFields';
import { isValidDic } from './dic';

export interface AresCompany extends Party {
  /** ISO date on which the company ceased to exist, null while it exists. */
  endedOn: string | null;
  /** True when `street` is free text from ARES that could not be split and may hold the town too. */
  addressUnsplit: boolean;
  /** True when ARES says the VAT registration behind `dic` ended, false when it says otherwise or nothing. */
  vatRegistrationEnded: boolean;
}

type VatStateKey = 'stavZdrojeDph' | 'stavZdrojeSkDph';

// Not read with aresText: it throws on a wrong type, and an optional state must not cost the user the whole answer.
function hasEnded(json: JsonRecord, key: VatStateKey): boolean {
  const register = own(json, 'seznamRegistraci');
  return isRecord(register) && own(register, key) === 'ZANIKLY';
}

function readCompany(json: unknown, requestedIco: string): AresCompany | null {
  if (!isRecord(json) || aresText(json, 'ico') !== requestedIco) return null;
  const name = aresText(json, 'obchodniJmeno');
  const sidlo = own(json, 'sidlo') ?? {};
  if (!name || !isRecord(sidlo)) return null;

  // A member of a VAT group invoices under the DIČ of the group.
  const groupDic = aresText(json, 'dicSkDph');
  const dic = [groupDic, aresText(json, 'dic')].find(isValidDic) ?? '';
  const { unsplit, ...address } = parseAresAddress(sidlo);
  const party: Party = { name, ...address, ico: requestedIco, dic };
  // Rejected, not truncated: a shortened company name on an invoice would be silently wrong.
  if (Object.values(party).some((value: string) => value.length > LIMITS.text)) return null;

  const endedOn = aresText(json, 'datumZaniku');
  return {
    ...party,
    endedOn: isIsoDate(endedOn) ? endedOn : null,
    addressUnsplit: unsplit,
    vatRegistrationEnded: hasEnded(json, isValidDic(groupDic) ? 'stavZdrojeSkDph' : 'stavZdrojeDph'),
  };
}

/** Maps an ARES response, untrusted input, to invoice details; null when it is not a usable answer for `requestedIco`. */
export function parseAresCompany(json: unknown, requestedIco: string): AresCompany | null {
  try {
    return readCompany(json, requestedIco);
  } catch {
    return null;
  }
}
