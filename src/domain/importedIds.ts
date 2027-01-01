import { isValidDic } from '../czech/dic';
import { compactIco, isValidIco } from '../czech/ico';

export type IdRemark = 'zerosAdded' | 'unreadable' | 'invalid';

export interface ImportedId {
  value: string;
  remark: IdRemark | null;
}

const BLANK: ImportedId = { value: '', remark: null };
const UNREADABLE: ImportedId = { value: '', remark: 'unreadable' };

// VAT numbers of the EU, Northern Ireland, Great Britain, Switzerland and Norway. Greece is EL. A digit comes at most
// two characters behind the country ("ATU1", "CHE-1", "FRXX1"), which "PLATCE 2024" does not have.
const FOREIGN_DIC =
  /^(?:AT|BE|BG|CH|CY|DE|DK|EE|EL|ES|FI|FR|GB|HR|HU|IE|IT|LT|LU|LV|MT|NL|NO|PL|PT|RO|SE|SI|SK|XI)(?=[A-Z-]{0,2}\d)[\dA-Z.+*-]+$/;

/**
 * The clean text of an IČO cell as a spreadsheet may have left it: without leading zeros, as a decimal, in scientific
 * notation or as the "####" of a narrow column.
 */
export function importedIco(text: string): ImportedId {
  let ico = compactIco(text).replace(/^(\d+)[.,]0+$/, '$1');
  if (/^#+$/.test(ico)) return UNREADABLE;
  if (/^\d+(?:[.,]\d+)?E[+-]?\d+$/i.test(ico)) {
    const exact = /^(\d)[.,](\d{7})E\+?0?7$/i.exec(ico);
    // With fewer decimals digits are gone; a guess could pass the check and belong to another company.
    if (!exact) return UNREADABLE;
    ico = `${exact[1]}${exact[2]}`;
  }
  // "-", "nemá", "0", "1" or zeros only stand for no IČO.
  if (!/\d/.test(ico) || /^(?:\d|0+)$/.test(ico)) return BLANK;
  if (isValidIco(ico)) return { value: ico, remark: null };
  const padded = ico.padStart(8, '0');
  if (ico.length < 8 && isValidIco(padded)) return { value: padded, remark: 'zerosAdded' };
  return { value: /^\d+$/.test(ico) ? ico : text, remark: 'invalid' };
}

/** The clean text of a DIČ cell with its country prefix; `ico` is the already read IČO of the same customer. */
export function importedDic(text: string, ico: string): ImportedId {
  const dic = text
    .replace(/^(?:DI[ČC]|VAT)[\s:]+/i, '')
    .replace(/\s/g, '')
    .toUpperCase();
  if (/^#+$/.test(dic)) return { value: text, remark: 'invalid' };
  if (!/[1-9]/.test(dic)) return BLANK;
  if (dic === ico && isValidIco(ico)) return { value: `CZ${dic}`, remark: null };
  if (FOREIGN_DIC.test(dic) || isValidDic(dic)) return { value: dic, remark: null };
  return { value: text, remark: 'invalid' };
}
