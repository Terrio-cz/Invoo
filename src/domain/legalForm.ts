const LEGAL_FORMS = new Set(['sro', 'spolsro', 'as', 'vos', 'ks', 'zs', 'ops']);
// Longer than any way to write one; spares long cells the replacement.
const MAX_LENGTH = 30;

/** A cell with a legal form alone: "s.r.o.", "spol. s r. o.", "as". */
export function isLegalForm(cell: string): boolean {
  return cell.length <= MAX_LENGTH && LEGAL_FORMS.has(cell.replace(/[\s.]/g, '').toLowerCase());
}

/** A company name with its legal form: "Ukázka s.r.o.", "Ukázka, a. s.". */
export function endsWithLegalForm(text: string): boolean {
  return /[\s,](?:s\.? ?r\.? ?o|(?:[akz]|o\. ?p|v\. ?o)\. ?s)\.?$/i.test(text);
}
