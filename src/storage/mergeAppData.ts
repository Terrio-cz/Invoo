import { customerKey } from '../domain/customerKey';
import { freeInvoiceIds } from '../domain/freeInvoiceIds';
import type { Invoice } from '../domain/invoice';
import { compareInvoiceNumbers } from '../domain/invoiceSort';
import { LIMITS } from '../domain/limits';
import { logoUrl, storeLogo, type StoredLogo } from '../domain/logos';
import type { AppData } from './appData';
import { parseAppData } from './appDataSchema';
import { isBlank } from './syncDecision';

export interface MergeReport {
  /** Invoices that came. */
  invoices: number;
  /** Those the target had under the same number with the same content, or had taken over before. */
  alreadyHere: number;
  /** Numbers of which the target holds another version of the same invoice, which stays. */
  kept: string[];
  /** Different invoices under a number the target already uses: each is added under a marked one. */
  renumbered: { from: string; to: string }[];
  /** Where an invoice that came is now, for those that did not keep their id. */
  movedIds: ReadonlyMap<string, string>;
  /** `kept`: the target has other details of the user, and they stay. */
  profile: 'taken' | 'kept' | 'same';
  /** Added invoices for whose logo there was no room. */
  withoutLogo: number;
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

// The number is no longer one of a series (invoiceNumber.ts), so the next invoice is numbered as if it was not there.
const MARK = / \(stará adresa(?: \d+)?\)$/;

// An id Invoo makes for a row is random and stays through every edit; an import and the migration give fixed ones.
const RANDOM_ROW_ID = /^[0-9a-f]{8}$/;

function markedNumber(number: string, n: number): string {
  const mark = n === 1 ? ' (stará adresa)' : ` (stará adresa ${n})`;
  return number.slice(0, LIMITS.text - mark.length) + mark;
}

const numberOf = (invoice: Invoice) => invoice.number.trim();
/** The same for two invoices only when one was made from the other; empty when the rows do not tell. */
const rowsOf = ({ items }: Invoice) =>
  items.some(({ id }) => RANDOM_ROW_ID.test(id)) ? items.map(({ id }) => id).join() : '';
const norm = (text: string) => text.trim().toLowerCase();

function groupBy(invoices: readonly Invoice[], keyOf: (invoice: Invoice) => string): Map<string, Invoice[]> {
  const groups = new Map<string, Invoice[]>();
  for (const invoice of invoices) {
    const key = keyOf(invoice);
    const group = groups.get(key);
    if (group) group.push(invoice);
    else groups.set(key, [invoice]);
  }
  return groups;
}

/**
 * What an invoice says, as comparable text: without what Invoo gives it (ids, number, time of saving) and the marks the
 * user adds later. Both sides come from parseAppData, so the order of keys is the same. A logo counts by its picture,
 * as one id means another logo on each side; the pictures are numbered, not copied into ten thousand texts.
 */
function contentReader(): (logos: readonly StoredLogo[]) => (invoice: Invoice) => string {
  const pictures = new Map<string, string>();
  const nameOf = (dataUrl: string) => {
    const name = pictures.get(dataUrl) ?? String(pictures.size);
    pictures.set(dataUrl, name);
    return name;
  };
  return (logos) => {
    const names = new Map(logos.map((logo) => [logo.id, nameOf(logo.dataUrl)]));
    return (invoice) =>
      JSON.stringify({
        ...invoice,
        id: '',
        number: '',
        savedAt: '',
        paid: false,
        paidAt: null,
        sentAt: null,
        remindedAt: null,
        items: invoice.items.map((item) => ({ ...item, id: '' })),
        appearance: { ...invoice.appearance, logoId: names.get(invoice.appearance.logoId ?? '') ?? null },
      });
  };
}

interface Match {
  invoice: Invoice;
  same: boolean;
}

/**
 * Finds the invoices the target already has: by number, then under the number an earlier transfer marked, then those
 * renumbered since, by their rows (the variable symbol follows the number) or by content. Every invoice goes through one
 * step before any goes through the next, and each of the target's is matched once, so a looser match never takes the
 * one that belongs to another.
 */
function findMatches(target: AppData, incoming: AppData): Map<Invoice, Match> {
  const contentOf = contentReader();
  const [targetContent, incomingContent] = [contentOf(target.logos), contentOf(incoming.logos)];
  const contents = new Map(target.invoices.map((invoice) => [invoice, targetContent(invoice)]));
  const byNumber = groupBy(target.invoices, numberOf);
  const marked = target.invoices.filter((invoice) => MARK.test(numberOf(invoice)));
  const byUnmarked = groupBy(marked, (invoice) => numberOf(invoice).replace(MARK, ''));
  const byRows = groupBy(target.invoices, rowsOf);
  const byContent = groupBy(target.invoices, (invoice) => contents.get(invoice) ?? '');
  const matches = new Map<Invoice, Match>();
  const used = new Set<Invoice>();

  const match = (candidatesFor: (invoice: Invoice, content: string) => Invoice[], orVersion: boolean) => {
    for (const invoice of incoming.invoices) {
      if (matches.has(invoice)) continue;
      const content = incomingContent(invoice);
      const free = candidatesFor(invoice, content).filter((candidate) => !used.has(candidate));
      const same = free.find((candidate) => contents.get(candidate) === content);
      const isVersion = (candidate: Invoice) =>
        candidate.issueDate === invoice.issueDate && customerKey(candidate.customer) === customerKey(invoice.customer);
      const found = same ?? (orVersion ? free.find(isVersion) : undefined);
      if (!found) continue;
      used.add(found);
      matches.set(invoice, { invoice: found, same: found === same });
    }
  };
  match((invoice) => byNumber.get(numberOf(invoice)) ?? [], true);
  match((invoice) => byUnmarked.get(numberOf(invoice)) ?? [], true);
  const madeHere = (invoice: Invoice) => rowsOf(invoice) !== '';
  match((invoice) => (madeHere(invoice) ? (byRows.get(rowsOf(invoice)) ?? []) : []), true);
  // Without rows that tell, only a variable symbol says that two invoices of one content are not two alike.
  const byContentOnly = (invoice: Invoice) => !madeHere(invoice) && invoice.variableSymbol !== '';
  match((invoice, content) => (byContentOnly(invoice) ? (byContent.get(content) ?? []) : []), false);
  return matches;
}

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
  const reserved = new Set(incoming.invoices.map(numberOf));
  const targetIds = new Set(target.invoices.map(({ id }) => id));
  const freeId = freeInvoiceIds(new Set([...targetIds, ...arriving.map(({ id }) => id)]));
  const renumbered: MergeReport['renumbered'] = [];
  let withoutLogo = 0;

  const freeNumber = (invoice: Invoice): string => {
    const from = numberOf(invoice);
    if (!numbers.has(from)) return invoice.number;
    let n = 1;
    while (numbers.has(markedNumber(from, n)) || reserved.has(markedNumber(from, n))) n += 1;
    const to = markedNumber(from, n);
    renumbered.push({ from, to });
    return to;
  };
  const added = arriving.map((invoice): Invoice => {
    const number = freeNumber(invoice);
    numbers.add(number.trim());
    const logoId = logos.take(invoice.appearance.logoId);
    if (logoId === null && invoice.appearance.logoId !== null) withoutLogo += 1;
    const id = targetIds.has(invoice.id) ? freeId(invoice.number) : invoice.id;
    return { ...invoice, id, number, appearance: { ...invoice.appearance, logoId } };
  });
  return { added, renumbered, withoutLogo };
}

/**
 * The target with everything of `incoming` it lacks. What the target has stays as it is, and every invoice that is not
 * added is counted or named in the report. Throws the Czech reason, with nothing merged, when it does not fit.
 */
export function mergeAppData(target: AppData, incoming: AppData): MergedAppData {
  const invoices = incoming.invoices.length;
  const untouched = { alreadyHere: 0, kept: [], renumbered: [], movedIds: new Map<string, string>(), withoutLogo: 0 };
  if (isBlank(incoming)) return { data: target, report: { ...untouched, invoices, profile: 'same' } };
  if (isBlank(target)) return { data: incoming, report: { ...untouched, invoices, profile: 'taken' } };

  const matches = findMatches(target, incoming);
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
    kept: [...matches].filter(([, { same }]) => !same).map(([invoice]) => numberOf(invoice)),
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
