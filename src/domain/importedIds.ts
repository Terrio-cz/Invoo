import { isValidDic } from '../czech/dic';
import { compactIco, isValidIco } from '../czech/ico';

export type IdRemark = 'zerosAdded' | 'unreadable' | 'invalid';

export interface ImportedId {
  value: string;
  remark: IdRemark | null;
}

const BLANK: ImportedId = { value: '', remark: null };

/** `="00001121"`, written so that a spreadsheet keeps the zeros, → `00001121`. */
function unwrapped(text: string): string {
  return /^="([^"]*)"$/.exec(text.trim())?.[1] ?? text;
}

/** An IČO as a spreadsheet may have left it: without leading zeros, as a decimal or in scientific notation. */
export function importedIco(text: string): ImportedId {
  const written = unwrapped(text);
  let ico = compactIco(written).replace(/^(\d+)[.,]0+$/, '$1');
  if (/^\d+(?:[.,]\d+)?E[+-]?\d+$/i.test(ico)) {
    const exact = /^(\d)[.,](\d{7})E\+?0?7$/i.exec(ico);
    // With fewer decimals digits are gone; a guess could pass the check and belong to another company.
    if (!exact) return { value: '', remark: 'unreadable' };
    ico = `${exact[1]}${exact[2]}`;
  }
  // "-", "0", "nemá" or zeros only stand for no IČO.
  if (ico.replace(/\D/g, '').length < 4 || !/[1-9]/.test(ico)) return BLANK;
  if (isValidIco(ico)) return { value: ico, remark: null };
  const padded = ico.padStart(8, '0');
  if (ico.length < 8 && isValidIco(padded)) return { value: padded, remark: 'zerosAdded' };
  return { value: /^\d+$/.test(ico) ? ico : written, remark: 'invalid' };
}

/** A DIČ with its country prefix; `ico` is the already read IČO of the same customer. */
export function importedDic(text: string, ico: string): ImportedId {
  const written = unwrapped(text);
  const dic = written.replace(/\s/g, '').toUpperCase();
  if (!/[1-9]/.test(dic)) return BLANK;
  if (dic === ico) return { value: `CZ${dic}`, remark: null };
  const foreign = /^(?!CZ)[A-Z]{2}[\dA-Z.+*-]+$/.test(dic);
  if (foreign || isValidDic(dic)) return { value: dic, remark: null };
  return { value: written, remark: 'invalid' };
}
