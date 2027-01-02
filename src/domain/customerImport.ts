import { compactIco } from '../czech/ico';
import { customerKey } from './customerKey';
import type { ReadCustomers, RowRemark, RowSkip } from './customerRows';
import { cutText } from './importedText';
import type { Party } from './invoice';
import { mergeParties } from './partyMerge';

/** A Czech sentence or heading and the customers or rows it is about. */
export interface CustomerNote {
  text: string;
  names: string[];
}

/** What the import would do to the customers as they are now. */
export interface CustomerImportPlan {
  added: Party[];
  completed: Party[];
  unchanged: number;
  /** Every customer of the file is a saved one. */
  allSaved: boolean;
  skipped: CustomerNote[];
  /** What the user can act on. */
  warnings: CustomerNote[];
  /** What is only good to know. */
  notes: CustomerNote[];
}

type Remark = RowRemark | 'icoShared';

const REMARKS: Record<Remark, string> = {
  icoInvalid: 'IČO neprošlo kontrolou. Necháme ho, jak je, zkontroluj ho.',
  icoUnreadable: 'IČO v souboru zkrátil Excel a nejde přečíst. Zůstane prázdné, doplň ho.',
  icoShared: 'Stejné neplatné IČO má víc odběratelů. Zůstane prázdné, doplň ho.',
  dicInvalid: 'České DIČ má tvar CZ a 8 až 10 číslic. Necháme ho, jak je, zkontroluj ho.',
  zerosAdded: 'Excel smazal nuly na začátku IČO, doplnili jsme je.',
};

const SAME_NAME = 'Odběratele se stejným názvem, ale jiným nebo chybějícím IČO budeš mít v seznamu víckrát.';
const OVER_LIMIT = 'Invoo pojme nejvýš 5 000 odběratelů. Tihle se už nevejdou.';
const REPEATED = 'V souboru jsou víckrát, bereme první řádek.';

const SKIPPED: Record<RowSkip, string> = {
  aboveHeading: 'Řádky nad nadpisem',
  noName: 'Řádky bez názvu',
  broken: 'Řádky s údaji navíc, nejspíš kvůli čárce v názvu',
  tooLong: 'Řádky s příliš dlouhým textem',
};

const SHOWN_NAME = 40;

const shown = (name: string) => (name.length > SHOWN_NAME ? `${cutText(name, SHOWN_NAME)}…` : name);

const nameKey = (party: Party) => customerKey({ ...party, ico: '' });

/** The notes that are about somebody. */
function filled(notes: readonly (readonly [text: string, names: readonly string[]])[]): CustomerNote[] {
  return notes.filter(([, names]) => names.length > 0).map(([text, names]) => ({ text, names: names.map(shown) }));
}

interface Incoming {
  party: Party;
  remarks: Remark[];
}

/**
 * An invalid IČO under several names, in the file or among the saved customers, is a filler ("12345678") that would make
 * one customer of them. Only the saved customer it belongs to keeps it. A DIČ made of the filler goes with it.
 */
function withoutFillers(customers: readonly Incoming[], saved: readonly Party[]): Incoming[] {
  const isInvalid = ({ remarks }: Incoming) => remarks.includes('icoInvalid');
  const savedNames = new Map<string, Set<string>>();
  const allNames = new Map<string, Set<string>>();
  const remember = (names: Map<string, Set<string>>, party: Party) => {
    const key = customerKey(party);
    names.set(key, (names.get(key) ?? new Set()).add(nameKey(party)));
  };
  for (const party of saved) {
    remember(savedNames, party);
    remember(allNames, party);
  }
  for (const { party } of customers.filter(isInvalid)) remember(allNames, party);

  return customers.map((customer) => {
    const { party, remarks } = customer;
    const key = customerKey(party);
    const shared = isInvalid(customer) && (allNames.get(key)?.size ?? 0) > 1;
    if (!shared || savedNames.get(key)?.has(nameKey(party))) return customer;
    const shownRemarks = remarks.map((remark) => (remark === 'icoInvalid' ? 'icoShared' : remark));
    if (compactIco(party.dic).replace(/^CZ/i, '') !== compactIco(party.ico)) {
      return { party: { ...party, ico: '' }, remarks: shownRemarks };
    }
    return { party: { ...party, ico: '', dic: '' }, remarks: shownRemarks.filter((remark) => remark !== 'dicInvalid') };
  });
}

/** The added customers whose name another customer has too, each name once. */
function sameNames(customers: readonly Party[], added: readonly Party[]): string[] {
  const counts = new Map<string, number>();
  for (const party of customers) counts.set(nameKey(party), (counts.get(nameKey(party)) ?? 0) + 1);
  const names = new Map<string, string>();
  for (const party of added) {
    const key = nameKey(party);
    if ((counts.get(key) ?? 0) > 1 && !names.has(key)) names.set(key, party.name);
  }
  return [...names.values()];
}

export function planCustomerImport(read: ReadCustomers, saved: readonly Party[]): CustomerImportPlan {
  const incoming = withoutFillers(read.customers, saved);
  const merged = mergeParties(
    saved,
    incoming.map(({ party }) => party),
  );

  const added = new Set(merged.added.map(customerKey));
  const dicFilled = new Set(
    saved.flatMap((before, index) => {
      const after = merged.customers[index];
      return after && after.dic !== before.dic ? [customerKey(after)] : [];
    }),
  );
  const seen = new Set<string>();
  const remarked = new Map<Remark, string[]>();
  for (const { party, remarks } of incoming) {
    const key = customerKey(party);
    if (seen.has(key)) continue;
    seen.add(key);
    // A saved customer keeps its IČO, so only a DIČ taken over is worth checking there.
    for (const remark of remarks) {
      if (!added.has(key) && !(remark === 'dicInvalid' && dicFilled.has(key))) continue;
      const names = remarked.get(remark) ?? [];
      names.push(party.name);
      remarked.set(remark, names);
    }
  }

  const namesOf = (parties: readonly Party[]) => parties.map(({ name }) => name);
  const remarkNote = (remark: Remark) => [REMARKS[remark], remarked.get(remark) ?? []] as const;
  const skipNote = (reason: RowSkip) =>
    [SKIPPED[reason], read.skipped.filter((row) => row.reason === reason).map(({ label }) => label)] as const;

  const matched = merged.completed.length + merged.unchanged.length;
  const lost = merged.leftOut.length > 0 || read.skipped.some(({ reason }) => reason !== 'aboveHeading');
  return {
    added: merged.added,
    completed: merged.completed,
    unchanged: merged.unchanged.length,
    allSaved: matched > 0 && merged.added.length === 0 && !lost,
    skipped: filled([skipNote('aboveHeading'), skipNote('noName'), skipNote('broken'), skipNote('tooLong')]),
    warnings: filled([
      remarkNote('icoInvalid'),
      remarkNote('icoUnreadable'),
      remarkNote('icoShared'),
      remarkNote('dicInvalid'),
      [SAME_NAME, sameNames(merged.customers, merged.added)],
      [OVER_LIMIT, namesOf(merged.leftOut)],
    ]),
    notes: filled([remarkNote('zerosAdded'), [REPEATED, namesOf(merged.repeated)]]),
  };
}
