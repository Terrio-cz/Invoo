import { isIsoDate } from '../domain/dates';
import type { Party } from '../domain/invoice';
import { LIMITS } from '../domain/limits';
import { isRecord, own } from '../storage/untrustedJson';
import { parseAresAddress } from './aresAddress';
import { aresText } from './aresFields';
import { isValidDic } from './dic';

export interface AresCompany extends Party {
  /** ISO date on which the company ceased to exist, null while it exists. */
  endedOn: string | null;
}

function readCompany(json: unknown, requestedIco: string): AresCompany | null {
  if (!isRecord(json) || aresText(json, 'ico') !== requestedIco) return null;
  const name = aresText(json, 'obchodniJmeno');
  const sidlo = own(json, 'sidlo') ?? {};
  if (!name || !isRecord(sidlo)) return null;

  // A member of a VAT group invoices under the DIČ of the group.
  const dic = [aresText(json, 'dicSkDph'), aresText(json, 'dic')].find(isValidDic) ?? '';
  const party: Party = { name, ...parseAresAddress(sidlo), ico: requestedIco, dic };
  // Rejected, not truncated: a shortened company name on an invoice would be silently wrong.
  if (Object.values(party).some((value: string) => value.length > LIMITS.text)) return null;

  const endedOn = aresText(json, 'datumZaniku');
  return { ...party, endedOn: isIsoDate(endedOn) ? endedOn : null };
}

/** Maps an ARES response, untrusted input, to invoice details; null when it is not a usable answer for `requestedIco`. */
export function parseAresCompany(json: unknown, requestedIco: string): AresCompany | null {
  try {
    return readCompany(json, requestedIco);
  } catch {
    return null;
  }
}
