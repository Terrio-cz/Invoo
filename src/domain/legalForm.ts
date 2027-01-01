// "SE" is left out: only in upper case it is no Czech word.
const FORMS = [
  's.r.o.',
  'spol. s r.o.',
  'a.s.',
  'v.o.s.',
  'k.s.',
  'z.s.',
  'z.ú.',
  'o.p.s.',
  'p.o.',
  's.p.',
  'příspěvková organizace',
  'státní podnik',
  'družstvo',
];

// Longer than any way to write one; spares long texts the search.
const MAX_LENGTH = 50;

const WINDING_UP = 'v\\s+likvidaci';

/** Lower case without diacritics: "Družstvo" and "DRUZSTVO" are one word. */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase();

const letters = (text: string) => text.replace(/[\s.]/g, '');

/** A form behind a name. Two letters without a dot are a word of their own: "ks", "po", "as". */
function behindName(form: string): string {
  const parts = form.split(/[\s.]+/).filter((part) => part !== '');
  if (!form.includes('.')) return parts.join('\\s+');
  return `${parts.join(parts.length > 2 ? '\\.?\\s*' : '\\.\\s*')}\\.?`;
}

const ALONE = new Set(FORMS.map((form) => letters(plain(form))));
const ALONE_WINDING_UP = new RegExp(`(?:^|[\\s,]+)${WINDING_UP}$`, 'i');
const BEHIND_NAME = new RegExp(
  `[\\s,](?:(?:${FORMS.map((form) => behindName(plain(form))).join('|')})(?:[\\s,]+${WINDING_UP})?|${WINDING_UP})$`,
);

/** A cell with a legal form alone: "s.r.o.", "spol. s r. o.", "as", "SE", "a.s. v likvidaci", "v likvidaci". */
export function isLegalForm(cell: string): boolean {
  if (cell.length > MAX_LENGTH) return false;
  const text = cell.trim();
  if (text === '') return false;
  const form = text.replace(ALONE_WINDING_UP, '');
  return form === '' || form === 'SE' || ALONE.has(letters(plain(form)));
}

/** A company name with its legal form: "Ukázka s.r.o.", "Ukázka, a. s.", "Ukázka SE", "Bytové družstvo". */
export function endsWithLegalForm(text: string): boolean {
  const end = text.trimEnd().slice(-MAX_LENGTH);
  return /[\s,]SE$/.test(end) || BEHIND_NAME.test(plain(end));
}
