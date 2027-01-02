import { customerKey } from '../domain/customerKey';
import { freeInvoiceIds } from '../domain/freeInvoiceIds';
import type { Invoice } from '../domain/invoice';
import type { InvoiceMark } from '../domain/invoiceMark';
import { compareInvoiceNumbers } from '../domain/invoiceSort';
import { LIMITS } from '../domain/limits';
import { logoUrl, storeLogo, type StoredLogo } from '../domain/logos';
import type { AppData } from './appData';
import { parseAppData } from './appDataSchema';
import { missingMarks } from './invoiceMarks';
import { findMatches, numberOf, type RememberedId } from './invoiceMatch';
import { isBlank } from './syncDecision';

export interface MergeReport {
  /** Invoices that came. */
  invoices: number;
  /** Those the target had under the same number with the same content, or had taken over before. */
  alreadyHere: number;
  /** Invoices of which the target holds another version, which stays: the number it has here, and the one it came with. */
  kept: { number: string; from: string }[];
  /** Invoices the target has without a mark they have where they come from; here they stay as they are. */
  marked: { number: string; marks: InvoiceMark[] }[];
  /** Different invoices under a number the target already uses: each is added under a marked one. */
  renumbered: { from: string; to: string }[];
  /** Where an invoice that came is now, for those that did not keep their id. */
  movedIds: ReadonlyMap<string, string>;
  /** `kept`: the target has other details of the user, and they stay. */
  profile: 'taken' | 'kept' | 'same';
  /** Added invoices for whose logo there was no room. */
  /** The numbers here of the added invoices whose logo found no room. */
  withoutLogo: string[];
}

export interface MergedAppData {
  /** The same object as the target when there is nothing to add. */
  data: AppData;
  report: MergeReport;
}

export const TOO_MANY_INVOICES =
  'Tolik faktur se do Invoo nevejde, pojme jich nejvýš 10 000. Nic se nepřeneslo a na obou adresách zůstalo všechno, ' +
  'jak bylo. Smaž na invoo.cz faktury, které nepotřebuješ, a přenes je znovu.';
const UNREADABLE_RESULT =
  'Faktury se nepodařilo spojit tak, aby je Invoo zase přečetlo. Nic se nepřeneslo a na obou adresách zůstalo ' +
  'všechno, jak bylo. Na staré adrese si stáhni zálohu.';

// Room for the longest mark, so that a number is always cut at the same place.
const MAX_MARKED = LIMITS.text - ` (stará adresa ${LIMITS.invoices * 2})`.length;

/**
 * Gives a taken number a mark (invoiceMatch.ts knows it again) no number of `taken` has. Such a number is none of a
 * series (invoiceNumber.ts), so the next invoice is numbered as if it was not there.
 */
function freeMarkedNumbers(taken: ReadonlySet<string>): (number: string) => string {
  // Remembered per number: many that differ only in spaces would otherwise search from the start each time.
  const last = new Map<string, number>();
  return (number) => {
    const start = number.slice(0, MAX_MARKED);
    let n = last.get(start) ?? 0;
    let marked: string;
    do {
      n += 1;
      marked = `${start} (stará adresa${n === 1 ? '' : ` ${n}`})`;
    } while (taken.has(marked));
    last.set(start, n);
    return marked;
  };
}

const norm = (text: string) => text.trim().toLowerCase();

/** Takes logos over into `logos`, each once, until they are full. */
class LogoTransfer {
  private readonly moved = new Map<string, string | null>();

  constructor(
    public logos: StoredLogo[],
    private readonly incoming: readonly StoredLogo[],
  ) {}

  /** The id of an incoming logo here; null when there is no room for it. */
  take(id: string | null): string | null {
    if (id === null) return null;
    const known = this.moved.get(id);
    if (known !== undefined) return known;
    const dataUrl = logoUrl(this.incoming, id);
    const fits = this.logos.length < LIMITS.logos || this.logos.some((logo) => logo.dataUrl === dataUrl);
    if (dataUrl === null || !fits) {
      this.moved.set(id, null);
      return null;
    }
    const stored = storeLogo(this.logos, dataUrl);
    this.logos = stored.logos;
    this.moved.set(id, stored.id);
    return stored.id;
  }
}

/** The target's entries, then those it lacks, up to the limit. An entry without a key says nothing and is left out. */
function withMissing<T>(saved: T[], incoming: readonly T[], keyOf: (entry: T) => string, limit: number): T[] {
  const known = new Set(saved.map(keyOf));
  const missing = incoming.filter((entry) => {
    const key = keyOf(entry);
    if (key === '' || known.has(key)) return false;
    known.add(key);
    return true;
  });
  const added = missing.slice(0, Math.max(0, limit - saved.length));
  return added.length === 0 ? saved : [...saved, ...added];
}

/** The details without the look: the same user may have chosen another colour meanwhile. */
function sameProfile(a: AppData['supplier'], b: AppData['supplier']): boolean {
  const details = (profile: AppData['supplier']) => JSON.stringify({ ...profile, appearance: null });
  return b === null || details(a) === details(b);
}

/** The earlier backup, and none unless both sides have one: a backup of one side lacks the invoices of the other. */
function commonBackup(a: string | null, b: string | null): string | null {
  if (a === null || b === null) return null;
  return a < b ? a : b;
}

/** Keeps the numbers and ids that are free; a taken one is replaced, so nothing of the target is. */
function addInvoices(target: AppData, incoming: AppData, arriving: Invoice[], logos: LogoTransfer) {
  const numbers = new Set(target.invoices.map(numberOf));
  const markedFor = freeMarkedNumbers(new Set([...numbers, ...incoming.invoices.map(numberOf)]));
  const targetIds = new Set(target.invoices.map(({ id }) => id));
  const freeId = freeInvoiceIds(new Set([...targetIds, ...arriving.map(({ id }) => id)]));
  const renumbered: MergeReport['renumbered'] = [];
  const withoutLogo: string[] = [];

  const freeNumber = (invoice: Invoice): string => {
    const from = numberOf(invoice);
    if (!numbers.has(from)) return invoice.number;
    const to = markedFor(from);
    renumbered.push({ from, to });
    return to;
  };
  const added = arriving.map((invoice): Invoice => {
    const number = freeNumber(invoice);
    numbers.add(number.trim());
    const logoId = logos.take(invoice.appearance.logoId);
    if (logoId === null && invoice.appearance.logoId !== null) withoutLogo.push(number);
    const id = targetIds.has(invoice.id) ? freeId(invoice.number) : invoice.id;
    return { ...invoice, id, number, appearance: { ...invoice.appearance, logoId } };
  });
  return { added, renumbered, withoutLogo };
}

/**
 * The target with everything of `incoming` it lacks. What the target has stays as it is, and every invoice that is not
 * added is counted or named in the report. Throws the Czech reason, with nothing merged, when it does not fit.
 * `remembered`: what an earlier transfer into this target brought, when that is known.
 */
export function mergeAppData(target: AppData, incoming: AppData, remembered?: RememberedId): MergedAppData {
  const invoices = incoming.invoices.length;
  const untouched = {
    alreadyHere: 0,
    kept: [],
    marked: [],
    renumbered: [],
    movedIds: new Map<string, string>(),
    withoutLogo: [],
  };
  if (isBlank(incoming)) return { data: target, report: { ...untouched, invoices, profile: 'same' } };
  if (isBlank(target)) return { data: incoming, report: { ...untouched, invoices, profile: 'taken' } };

  const matches = findMatches(target, incoming, remembered);
  const arriving = incoming.invoices.filter((invoice) => !matches.has(invoice));
  if (target.invoices.length + arriving.length > LIMITS.invoices) throw new Error(TOO_MANY_INVOICES);

  const logos = new LogoTransfer(target.logos, incoming.logos);
  let { supplier } = target;
  if (supplier === null && incoming.supplier !== null) {
    const { appearance } = incoming.supplier;
    supplier = { ...incoming.supplier, appearance: { ...appearance, logoId: logos.take(appearance.logoId) } };
  }
  const { added, renumbered, withoutLogo } = addInvoices(target, incoming, arriving, logos);

  const found = [...matches.values()];
  const movedIds = new Map<string, string>();
  for (const [from, { invoice }] of matches) if (from.id !== invoice.id) movedIds.set(from.id, invoice.id);
  arriving.forEach((from, i) => {
    const to = added[i];
    if (to && to.id !== from.id) movedIds.set(from.id, to.id);
  });
  const report: MergeReport = {
    invoices,
    alreadyHere: found.filter(({ same }) => same).length,
    kept: [...matches]
      .filter(([, { same }]) => !same)
      .map(([from, { invoice }]) => ({ number: numberOf(invoice), from: numberOf(from) })),
    marked: [...matches]
      .map(([from, { invoice }]) => ({ number: numberOf(invoice), marks: missingMarks(invoice, from) }))
      .filter(({ marks }) => marks.length > 0),
    renumbered,
    movedIds,
    profile: supplier !== target.supplier ? 'taken' : sameProfile(supplier, incoming.supplier) ? 'same' : 'kept',
    withoutLogo,
  };

  const customers = withMissing(target.customers, incoming.customers, customerKey, LIMITS.customers);
  const items = withMissing(target.items, incoming.items, ({ description }) => norm(description), LIMITS.catalog);
  const nothingNew =
    added.length === 0 && supplier === target.supplier && customers === target.customers && items === target.items;
  if (nothingNew) return { data: target, report };

  const data: AppData = {
    ...target,
    supplier,
    invoices:
      added.length === 0
        ? target.invoices
        : [...target.invoices, ...added].sort((a, b) => compareInvoiceNumbers(b.number, a.number)),
    customers,
    items,
    logos: logos.logos,
    lastBackupAt: commonBackup(target.lastBackupAt, incoming.lastBackupAt),
  };
  try {
    parseAppData(JSON.stringify(data));
  } catch {
    throw new Error(UNREADABLE_RESULT);
  }
  return { data, report };
}
