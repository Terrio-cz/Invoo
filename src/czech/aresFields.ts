import { own, type JsonRecord } from '../storage/untrustedJson';

// Readers for the ARES response. A missing field is empty; one of an unexpected type throws, because the response is
// then not the format this app knows.

/** One line of plain text: control characters and whitespace runs become a space, invisible characters are removed. */
export function aresText(record: JsonRecord, key: string): string {
  const value = own(record, key) ?? '';
  if (typeof value !== 'string') throw new Error(`Unexpected ARES field: ${key}`);
  return value
    .replace(/\p{Cf}/gu, '')
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .trim();
}

/** The digits of a non-negative integer, '' when missing. */
export function aresNumber(record: JsonRecord, key: string): string {
  const value = own(record, key) ?? '';
  if (value === '') return '';
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Unexpected ARES field: ${key}`);
  }
  return String(value);
}

/** `aresText` of an address field, where ARES writes a value of dashes ("---") for one it does not know. */
export function aresAddressText(record: JsonRecord, key: string): string {
  const text = aresText(record, key);
  return /^[-–— ]+$/.test(text) ? '' : text;
}
