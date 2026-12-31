import { formatCzk } from '../domain/money';

const MONTHS = [
  'ledna',
  'února',
  'března',
  'dubna',
  'května',
  'června',
  'července',
  'srpna',
  'září',
  'října',
  'listopadu',
  'prosince',
];

/** A day inside a sentence: "3. ledna". */
export function dayText(iso: string): string {
  const [, month = '', day = ''] = iso.split('-');
  const name = MONTHS[Number(month) - 1];
  return name ? `${Number(day)}. ${name}` : '';
}

/** A day where there is little room: "3. 1." */
export function dayShort(iso: string): string {
  const [, month = '', day = ''] = iso.split('-');
  return day ? `${Number(day)}. ${Number(month)}.` : '';
}

/** A price as it stands in a field of the sentence: "28 500", "950,50", nothing for zero. parseCents reads it back. */
export function priceText(cents: number): string {
  return cents === 0
    ? ''
    : formatCzk(cents)
        .replace(/[\s\u00a0]*Kč$/, '')
        .replace(/,00$/, '');
}
