import { compactIco } from '../czech/ico';
import { customerKey } from '../domain/customerKey';
import type { Invoice } from '../domain/invoice';
import { variableSymbolFor } from '../domain/invoiceNumber';
import { filledItems } from '../domain/invoiceTotals';
import type { AppData } from './appData';
import { withoutMarks } from './invoiceMarks';

/** An invoice of the target that is the one that came; `same`: it says the same too. */
export interface InvoiceMatch {
  invoice: Invoice;
  same: boolean;
}

/** The id an earlier transfer left the invoice under (transferMemory.ts); undefined when none brought it. */
export type RememberedId = (invoice: Invoice) => string | undefined;

/** What the merge puts behind a taken number. */
export const NUMBER_MARK = / \(stará adresa(?: \d+)?\)$/;

// An id Invoo makes for a row is random and stays through every edit, and a copied invoice gets new ones; an import and
// the migration give fixed ones, the same in many invoices.
const RANDOM_ROW_ID = /^[0-9a-f]{8}$/;

export const numberOf = (invoice: Invoice) => invoice.number.trim();
const randomRows = ({ items }: Invoice) => [
  ...new Set(items.map(({ id }) => id).filter((id) => RANDOM_ROW_ID.test(id))),
];
const key = (...parts: unknown[]) => JSON.stringify(parts);

/**
 * The keys of one rule for an invoice. Two invoices go together by the rule when one has a key the other `asks` for;
 * nothing is compared pair by pair, as a file may hold thousands of invoices made to collide.
 */
type Keys = (invoice: Invoice, asks: boolean) => string[];

/** A part of a key for a rule that holds unless both sides say yes: each asks for the answers that go with its own. */
const unlessBoth = (answer: boolean, asks: boolean) => (asks ? (answer ? [false] : [false, true]) : [answer]);

/**
 * What two invoices that are one have in common: the customer, or the day. The day says nothing when each customer
 * has an IČO: with the same one they are one customer anyway, with two they are two.
 */
const dayOrCustomerKeys = ({ customer, issueDate }: Invoice, asks: boolean) => [
  key('customer', customerKey(customer)),
  ...unlessBoth(compactIco(customer.ico) !== '', asks).map((ico) => key('day', issueDate, ico)),
];

/**
 * One origin: a row made in Invoo in common, and the customer or the day. A row alone is not enough: an unsaved
 * invoice taken along can be finished at both addresses, each time for somebody else.
 */
const originKeys = (invoice: Invoice, asks: boolean, rows = randomRows(invoice)): string[] => {
  const shared = dayOrCustomerKeys(invoice, asks);
  return rows.flatMap((row) => shared.map((one) => key(row, one)));
};

/** Tells which invoices have one origin with `invoice`. Its keys are made once, however many are asked about. */
export function originOf(invoice: Invoice): (other: Invoice) => boolean {
  const asked = new Set(originKeys(invoice, true));
  return (other) => originKeys(other, false).some((name) => asked.has(name));
}

/** The same day and customer. Two invoices with rows made in Invoo need one in common, which is asked of originKeys. */
const dayAndCustomerKeys: Keys = (invoice, asks) =>
  unlessBoth(randomRows(invoice).length > 0, asks).map((made) =>
    key(invoice.issueDate, customerKey(invoice.customer), made),
  );

/**
 * What still makes the invoice under `id` the one that was brought there: the customer, the day or a row made in
 * Invoo. An invoice deleted here and written again under its number has the same id, and so has another one in data
 * that replaced what was here.
 */
const broughtKeys = (invoice: Invoice, id: string | undefined, asks: boolean): string[] =>
  id === undefined
    ? []
    : [...dayOrCustomerKeys(invoice, asks), ...randomRows(invoice).map((row) => key('row', row))].map((one) =>
        key(id, one),
      );

/** All an invoice says, with its variable symbol and without; null when that is not the one Invoo makes of the number. */
type Said = [exact: string, automatic: string | null];

const saysTheSame = ([exact, automatic]: Said, [otherExact, otherAutomatic]: Said) =>
  exact === otherExact || (automatic !== null && automatic === otherAutomatic);

/**
 * What an invoice says, as comparable text: without what Invoo gives it (ids, number, time of saving), the marks the
 * user adds later and empty rows. Both sides come from parseAppData, so the order of keys is the same. A logo counts by
 * its picture, as one id means another logo on each side. Pictures and texts are numbered: two are the same when their
 * numbers are, and the keys made of them stay short.
 */
function contentReader(): (data: AppData) => (invoice: Invoice) => Said {
  const known = new Map<string, string>();
  const nameOf = (text: string) => {
    const name = known.get(text) ?? String(known.size);
    known.set(text, name);
    return name;
  };
  return ({ invoices, logos }) => {
    const names = new Map(logos.map((logo) => [logo.id, nameOf(logo.dataUrl)]));
    const read = (invoice: Invoice): Said => {
      const said = {
        ...withoutMarks(invoice),
        id: '',
        number: '',
        items: filledItems(invoice.items).map((item) => ({ ...item, id: '' })),
        appearance: { ...invoice.appearance, logoId: names.get(invoice.appearance.logoId ?? '') ?? null },
      };
      const isAutomatic = invoice.variableSymbol === variableSymbolFor(numberOf(invoice));
      return [
        nameOf(JSON.stringify(said)),
        isAutomatic ? nameOf(JSON.stringify({ ...said, variableSymbol: null })) : null,
      ];
    };
    const all = new Map(invoices.map((invoice) => [invoice, read(invoice)]));
    return (invoice) => all.get(invoice) ?? ['', null];
  };
}

/** How many of the invoices have each row made in Invoo. */
function rowOwners(invoices: readonly Invoice[]): Map<string, number> {
  const owners = new Map<string, number>();
  for (const invoice of invoices) for (const row of randomRows(invoice)) owners.set(row, (owners.get(row) ?? 0) + 1);
  return owners;
}

/**
 * Finds the invoices the target already has. Losing an invoice is worse than having it twice, so whatever is not
 * certain is no match, and the invoice is added. The rules, the surest first:
 *
 * 1. an earlier transfer brought it and left it under an id that still can be it (broughtKeys), whatever was changed
 *    here since. The other rules only guess, for data that came another way: a backup, a linked file, Google Drive;
 * 2. the number, or the number an earlier transfer marked, and the same content, the same day and customer, or one
 *    origin;
 * 3. renumbered since: one origin and the same id, or rows no third invoice has.
 *
 * Every invoice goes through one rule before any goes through the next, and each of the target's is matched once, so a
 * looser rule never takes the one that belongs to another.
 */
export function findMatches(
  target: AppData,
  incoming: AppData,
  remembered: RememberedId = () => undefined,
): Map<Invoice, InvoiceMatch> {
  const read = contentReader();
  const [saidHere, saidComing] = [read(target), read(incoming)];
  const matches = new Map<Invoice, InvoiceMatch>();
  const used = new Set<Invoice>();

  const matchBy = (keysOf: Keys) => {
    const index = new Map<string, Invoice[]>();
    // Backwards: the first invoice of a key is the last of its list, where taking it away costs nothing.
    for (const invoice of [...target.invoices].reverse()) {
      for (const name of used.has(invoice) ? [] : keysOf(invoice, false)) {
        const group = index.get(name);
        if (group) group.push(invoice);
        else index.set(name, [invoice]);
      }
    }
    for (const invoice of incoming.invoices) {
      for (const name of matches.has(invoice) ? [] : keysOf(invoice, true)) {
        const group = index.get(name) ?? [];
        let found = group.pop();
        while (found && used.has(found)) found = group.pop();
        if (!found) continue;
        used.add(found);
        matches.set(invoice, { invoice: found, same: saysTheSame(saidComing(invoice), saidHere(found)) });
        break;
      }
    }
  };
  const under =
    (nameOf: (invoice: Invoice, asks: boolean) => string | null, keysOf: Keys): Keys =>
    (invoice, asks) => {
      const name = nameOf(invoice, asks);
      return name === null ? [] : keysOf(invoice, asks).map((one) => key(name, one));
    };

  matchBy((invoice, asks) => broughtKeys(invoice, asks ? remembered(invoice) : invoice.id, asks));

  const marked = (invoice: Invoice, asks: boolean) => {
    const number = numberOf(invoice);
    return asks ? number : NUMBER_MARK.test(number) ? number.replace(NUMBER_MARK, '') : null;
  };
  for (const number of [numberOf, marked]) {
    matchBy(under(number, (invoice, asks) => [(asks ? saidComing : saidHere)(invoice)[0]]));
    matchBy(under(number, dayAndCustomerKeys));
    matchBy(under(number, originKeys));
  }

  matchBy(under(({ id }) => id, originKeys));
  const [ownersHere, ownersComing] = [rowOwners(target.invoices), rowOwners(incoming.invoices)];
  matchBy((invoice, asks) => {
    const owners = asks ? ownersComing : ownersHere;
    return originKeys(
      invoice,
      asks,
      randomRows(invoice).filter((row) => owners.get(row) === 1),
    );
  });
  return matches;
}
