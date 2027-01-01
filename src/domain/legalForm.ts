// Without its dots only "sro" is no other word.
const UNDOTTED = ['s.r.o.', 'spol. s r.o.'];
// "as", "ks" and "po" are words, Aš is a town and "VOŠ", "ZŠ" are schools: these need a dot.
const DOTTED = ['a.s.', 'v.o.s.', 'k.s.', 'z.s.', 'z.ú.', 'o.p.s.', 'p.o.', 's.p.'];
const WORDS = ['příspěvková organizace', 'státní podnik', 'družstvo'];

// Longer than any way to write one; spares long texts the search.
const MAX_LENGTH = 50;

/**
 * Each letter in both cases, with and without its diacritics ("z.u.", "DRUZSTVO"). The text itself keeps its own, so
 * the š of Aš is no s, and no cell is rewritten for the search.
 */
function anyCase(text: string): string {
  return text.replace(/\p{L}/gu, (letter) => {
    const plain = letter.normalize('NFD')[0] ?? letter;
    return `[${[...new Set([letter, letter.toUpperCase(), plain, plain.toUpperCase()])].join('')}]`;
  });
}

function abbreviation(form: string, firstDot: string): string {
  const [first = '', ...rest] = anyCase(form)
    .split(/[\s.]+/)
    .filter((part) => part !== '');
  return `${first}${firstDot}\\s*${rest.join('\\.?\\s*')}\\.?`;
}

const words = (form: string) => anyCase(form).replace(/ /g, '\\s+');

// "SE" only in upper case, in lower case it is a Czech word.
const FORM = [
  ...UNDOTTED.map((form) => abbreviation(form, '\\.?')),
  ...DOTTED.map((form) => abbreviation(form, '\\.')),
  ...WORDS.map(words),
  'SE',
].join('|');
const WINDING_UP = words('v likvidaci');
const ENDING = `(?:(?:${FORM})(?:[\\s,]+${WINDING_UP})?|${WINDING_UP})`;
const ALONE = new RegExp(`^\\s*${ENDING}\\s*$`);
const BEHIND_NAME = new RegExp(`[\\s,]${ENDING}$`);

/** A cell with a legal form alone: "s.r.o.", "spol. s r. o.", "sro", "SE", "a.s. v likvidaci", "v likvidaci". */
export function isLegalForm(cell: string): boolean {
  return cell.length <= MAX_LENGTH && ALONE.test(cell);
}

/** A company name with its legal form: "Ukázka s.r.o.", "Ukázka, a. s.", "Ukázka SE", "Bytové družstvo". */
export function endsWithLegalForm(text: string): boolean {
  return BEHIND_NAME.test(text.trimEnd().slice(-MAX_LENGTH));
}
