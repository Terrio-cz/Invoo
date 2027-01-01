import { customerKey } from '../domain/customerKey';
import type { Invoice, Party } from '../domain/invoice';
import { invoiceSlug, variableSymbolFor } from '../domain/invoiceNumber';
import { filledItems } from '../domain/invoiceTotals';
import type { StoredLogo } from '../domain/logos';
import type { AppData } from './appData';

/** An invoice of the target that is the one that came; `same`: it says the same too. */
export interface InvoiceMatch {
  invoice: Invoice;
  same: boolean;
}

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
 * Whether two invoices come from one: they share a row made in Invoo and still have the day or the customer in common.
 * A row alone is not enough, as an unsaved invoice taken along can be finished at both addresses, each time for
 * somebody else.
 */
export function haveOneOrigin(a: Invoice, b: Invoice): boolean {
  const rows = new Set(randomRows(a));
  return (
    randomRows(b).some((id) => rows.has(id)) &&
    (a.issueDate === b.issueDate || customerKey(a.customer) === customerKey(b.customer))
  );
}

interface Content {
  invoice: Invoice;
  /** All it says, the variable symbol as it is. */
  exact: string;
  /** The same, the symbol aside; null when that is not the one Invoo makes of the number. */
  automatic: string | null;
  /** The same two without the name and address of the supplier, which the editor completes in an older invoice. */
  anySupplier: { exact: string; automatic: string | null };
}

/**
 * What an invoice says, as comparable text: without what Invoo gives it (ids, number, time of saving), the marks the
 * user adds later and empty rows. Both sides come from parseAppData, so the order of keys is the same. A logo counts by
 * its picture, as one id means another logo on each side. Pictures and texts are numbered: two are the same when their
 * numbers are, and the keys made of them stay short.
 */
function contentReader(): (logos: readonly StoredLogo[]) => (invoice: Invoice) => Content {
  const known = new Map<string, string>();
  const nameOf = (text: string) => {
    const name = known.get(text) ?? String(known.size);
    known.set(text, name);
    return name;
  };
  return (logos) => {
    const names = new Map(logos.map((logo) => [logo.id, nameOf(logo.dataUrl)]));
    return (invoice) => {
      const text = (changes: object) =>
        nameOf(
          JSON.stringify({
            ...invoice,
            id: '',
            number: '',
            savedAt: '',
            paid: false,
            paidAt: null,
            sentAt: null,
            remindedAt: null,
            items: filledItems(invoice.items).map((item) => ({ ...item, id: '' })),
            appearance: { ...invoice.appearance, logoId: names.get(invoice.appearance.logoId ?? '') ?? null },
            ...changes,
          }),
        );
      const isAutomatic = invoice.variableSymbol === variableSymbolFor(numberOf(invoice));
      const supplier = { ...invoice.supplier, party: null };
      return {
        invoice,
        exact: text({}),
        automatic: isAutomatic ? text({ variableSymbol: null }) : null,
        anySupplier: {
          exact: text({ supplier }),
          automatic: isAutomatic ? text({ supplier, variableSymbol: null }) : null,
        },
      };
    };
  };
}

const saysTheSame = (a: Content, b: Content) =>
  a.exact === b.exact || (a.automatic !== null && a.automatic === b.automatic);

/** Whether `now` is the supplier of before, at most with the missing details filled in. */
function isCompleted(before: Party, now: Party): boolean {
  return (Object.keys(before) as (keyof Party)[]).every(
    (field) => before[field].trim() === '' || before[field] === now[field],
  );
}

/** How often each row made in Invoo occurs, counted once per invoice. */
function rowOwners(contents: readonly Content[]): Map<string, Content[]> {
  const owners = new Map<string, Content[]>();
  for (const content of contents) {
    for (const row of randomRows(content.invoice)) owners.set(row, [...(owners.get(row) ?? []).slice(0, 1), content]);
  }
  return owners;
}

/**
 * Finds the invoices the target already has. Losing an invoice is worse than having it twice, so whatever is not
 * certain is no match, and the invoice is added. The rules, the surest first:
 *
 * 1. the number, or the number an earlier transfer marked, and the same content, the same day and customer, or one
 *    origin (haveOneOrigin);
 * 2. renumbered since: one origin and the same id, or rows no third invoice has;
 * 3. renumbered since, without rows made in Invoo (an import, the migration): the same content, and an id that says the
 *    target's invoice had the number of this one. Content alone would join two alike, sold on one day.
 *
 * Every invoice goes through one rule before any goes through the next, and each of the target's is matched once, so a
 * looser rule never takes the one that belongs to another. All of it is looked up, not searched for: a file may hold
 * thousands of invoices made to collide.
 */
export function findMatches(target: AppData, incoming: AppData): Map<Invoice, InvoiceMatch> {
  const contentOf = contentReader();
  const here = target.invoices.map(contentOf(target.logos));
  const coming = incoming.invoices.map(contentOf(incoming.logos));
  const matches = new Map<Invoice, InvoiceMatch>();
  const used = new Set<Content>();

  const match = (find: (content: Content) => Content | undefined, same?: true) => {
    for (const content of coming) {
      if (matches.has(content.invoice)) continue;
      const found = find(content);
      if (!found) continue;
      used.add(found);
      matches.set(content.invoice, { invoice: found.invoice, same: same ?? saysTheSame(content, found) });
    }
  };
  /** Matches the invoices that have a key in common. */
  const matchBy = (
    keysHere: (content: Content) => string[],
    keysComing = keysHere,
    accept: (coming: Content, here: Content) => boolean = () => true,
    same?: true,
  ) => {
    const index = new Map<string, Content[]>();
    for (const content of here) {
      for (const name of keysHere(content)) {
        const group = index.get(name);
        if (group) group.push(content);
        else index.set(name, [content]);
      }
    }
    match((content) => {
      for (const name of keysComing(content)) {
        const group = index.get(name) ?? [];
        while (group[0] && used.has(group[0])) group.shift();
        const found = group.find((candidate) => !used.has(candidate) && accept(content, candidate));
        if (found) return found;
      }
      return undefined;
    }, same);
  };

  const plain = ({ invoice }: Content) => numberOf(invoice);
  const unmarked = (content: Content) => {
    const number = plain(content);
    return NUMBER_MARK.test(number) ? number.replace(NUMBER_MARK, '') : null;
  };
  for (const numberHere of [plain, unmarked]) {
    const matchNumbered = (keysOf: (content: Content) => string[]) => {
      const keysWith = (number: string | null, content: Content) =>
        number === null ? [] : keysOf(content).map((name) => key(number, name));
      matchBy(
        (content) => keysWith(numberHere(content), content),
        (content) => keysWith(plain(content), content),
      );
    };
    matchNumbered(({ exact }) => [exact]);
    matchNumbered(({ invoice }) => [key(invoice.issueDate, customerKey(invoice.customer))]);
    matchNumbered(({ invoice }) =>
      randomRows(invoice).flatMap((row) => [
        key(row, 'day', invoice.issueDate),
        key(row, 'customer', customerKey(invoice.customer)),
      ]),
    );
  }

  matchBy(
    ({ invoice }) => [invoice.id],
    undefined,
    (a, b) => haveOneOrigin(a.invoice, b.invoice),
  );
  const [ownersHere, ownersComing] = [rowOwners(here), rowOwners(coming)];
  match((content) => {
    for (const row of randomRows(content.invoice)) {
      const [only, another] = ownersHere.get(row) ?? [];
      const unclear = another !== undefined || ownersComing.get(row)?.length !== 1;
      if (only && !unclear && !used.has(only) && haveOneOrigin(content.invoice, only.invoice)) return only;
    }
    return undefined;
  });

  const withoutSuffix = (id: string) => id.replace(/-\d+$/, '');
  /** An invoice gets its id from its first number and keeps it. */
  const isRenumbered = ({ invoice: { id, number } }: Content) => ![id, withoutSuffix(id)].includes(invoiceSlug(number));
  const contentKeys = (id: string, { anySupplier: { exact, automatic } }: Content) => [
    key(id, 'exact', exact),
    ...(automatic === null ? [] : [key(id, 'automatic', automatic)]),
  ];
  const sameImport = (a: Content, b: Content) =>
    (isRenumbered(a) || isRenumbered(b)) && isCompleted(a.invoice.supplier.party, b.invoice.supplier.party);
  const imported = (keysOf: (content: Content) => string[]) => (content: Content) =>
    randomRows(content.invoice).length > 0 ? [] : keysOf(content);
  matchBy(
    (content) => contentKeys(content.invoice.id, content),
    imported((content) => contentKeys(content.invoice.id, content)),
    sameImport,
    true,
  );
  // The id was taken when the invoice came, so it got the one of its number with "-2", "-3"…
  matchBy(
    (content) => (isRenumbered(content) ? contentKeys(withoutSuffix(content.invoice.id), content) : []),
    imported((content) => contentKeys(invoiceSlug(content.invoice.number), content)),
    sameImport,
    true,
  );
  return matches;
}
