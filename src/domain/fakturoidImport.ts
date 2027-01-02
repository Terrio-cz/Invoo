import type { FakturoidRow } from './fakturoidExport';
import { fakturoidFlag, fakturoidInvoice, SKIP_ROW, type FakturoidRemark } from './fakturoidInvoice';
import { customerKey } from './customerKey';
import { cutText } from './importedText';
import { importLimitProblem, mergeCustomers, type ImportedInvoice } from './importedRecords';
import type { Invoice, Party, SupplierSnapshot } from './invoice';
import { nextNumber } from './invoiceNumber';
import { compareInvoiceAge } from './invoiceSort';
import { invoiceTotals } from './invoiceTotals';
import { parseCents } from './money';
import { nameKey } from './nameKey';
import type { InvoiceRecords } from './records';
import { savedProfile, type SupplierProfile } from './supplierProfile';
import { hasUncheckedIco } from './uncheckedIco';

/** A Czech sentence or heading and the invoices it is about; no numbers when it is about the whole file. */
export interface FakturoidNote {
  text: string;
  numbers: string[];
}

/** What the import would do to the data as it is now. */
export interface FakturoidImportPlan {
  invoices: ImportedInvoice[];
  /** Issue dates of the invoices to import; empty when there is none. */
  firstDate: string;
  lastDate: string;
  totalCents: number;
  /** The supplier of the newest invoice to import. */
  supplier: SupplierSnapshot | null;
  newCustomers: number;
  skipped: FakturoidNote[];
  skippedCount: number;
  /** What the user can act on. */
  warnings: FakturoidNote[];
  /** What is only good to know. */
  notes: FakturoidNote[];
  /** Why the invoices cannot be imported although they are fine, else null. */
  problem: string | null;
}

export const SKIP_IN_FILE = {
  broken: 'Poškozené řádky a řádky bez čísla faktury',
  repeated: 'Čísla, která jsou v souboru víckrát (bereme jen první fakturu)',
  stored: 'Faktury, které už v Invoo máš (zůstanou beze změny)',
  taken: 'Čísla, pod kterými už máš v Invoo jinou fakturu',
} as const;

const REMARKS: Record<FakturoidRemark, { text: string; act: boolean }> = {
  advanceDue: {
    text: 'U těchto faktur byla odečtená záloha. Přidáme je s celou částkou a bez QR platby, zkontroluj, kolik opravdu zbývá zaplatit.',
    act: true,
  },
  taxDocument: {
    text: 'Tyto faktury souvisejí s jiným dokladem. Zkontroluj, že stejná částka není v Invoo dvakrát.',
    act: true,
  },
  rate: {
    text: 'U těchto faktur jsme sazbu DPH 12 % dopočítali z částek. Zkontroluj ji podle původní faktury.',
    act: true,
  },
  status: {
    text: 'U těchto faktur jsme nepoznali, jestli jsou zaplacené. Přidáme je jako nezaplacené, zkontroluj je.',
    act: true,
  },
  advancePaid: { text: 'U těchto faktur byla odečtená záloha, přidáme je s celou částkou.', act: false },
  uncollectible: { text: 'Fakturoid je vede jako nedobytné, tady budou nezaplacené.', act: false },
  date: { text: 'Datum zaplacení, odeslání nebo upomínky nejde použít, zůstane prázdné.', act: false },
  symbol: { text: 'Variabilní symbol nejsou jen číslice (nejvýš 10), zůstane prázdný.', act: false },
  subject: { text: 'Popis je moc dlouhý, konec zkrátíme.', act: false },
  account: { text: 'Číslo účtu není české nebo je v něm chyba. Necháme ho, jak je, ale bez QR platby.', act: false },
  accountConflict: { text: 'Číslo účtu a IBAN k sobě nepatří, proto budou bez QR platby.', act: false },
};

const SHOWN_NUMBER = 40;

const compact = (text: string) => text.replace(/\s/g, '');

function shortNumber(number: string): string {
  return number.length > SHOWN_NUMBER ? `${cutText(number, SHOWN_NUMBER)}…` : number;
}

function shownNumber(row: FakturoidRow, reason?: string): string {
  const shown = shortNumber(row.read('number'));
  const currency = row.read('currency').toUpperCase();
  return reason === SKIP_ROW.currency && /^[A-Z]{3}$/.test(currency) ? `${shown} (${currency})` : shown;
}

/** Collects the invoice numbers under each text, in the order the texts first came up. */
class NoteList {
  private readonly numbers = new Map<string, string[]>();

  add(text: string, number?: string): void {
    const list = this.numbers.get(text) ?? [];
    if (number !== undefined) list.push(number);
    this.numbers.set(text, list);
  }

  notes(): FakturoidNote[] {
    return [...this.numbers].map(([text, numbers]) => ({ text, numbers }));
  }
}

/** Whether the row states VAT or the reverse charge, so its supplier was a payer. */
function showsVat(row: FakturoidRow): boolean {
  if (fakturoidFlag(row.read('transferred tax liability'))) return true;
  const subtotal = parseCents(row.read('subtotal'));
  const total = parseCents(row.read('total'));
  if (subtotal === null || total === null) return false;
  return total !== subtotal && total - (parseCents(row.read('rounding adjustment')) ?? 0) !== subtotal;
}

/**
 * The VAT status of a row's supplier, by the first that tells: VAT in the file with this DIČ, the saved details with
 * this IČO, a stored payer's invoice with this DIČ. A DIČ alone does not make a payer, Czech non-payers often have one.
 */
function vatStatusReader(rows: readonly FakturoidRow[], stored: Invoice[], profile: SupplierProfile | null) {
  const taxed = new Set(rows.filter(showsVat).map((row) => compact(row.read('your vat no'))));
  const payers = stored.filter(({ supplier }) => supplier.vatPayer);
  const storedPayers = new Set(payers.map(({ supplier }) => compact(supplier.party.dic)));
  return (row: FakturoidRow): { vatPayer: boolean; guess: 'profile' | 'nonPayer' | null } => {
    const dic = compact(row.read('your vat no'));
    if (dic === '') return { vatPayer: false, guess: null };
    if (taxed.has(dic)) return { vatPayer: true, guess: null };
    if (profile !== null && compact(profile.party.ico) === compact(row.read('your registration no'))) {
      return { vatPayer: profile.vatPayer, guess: 'profile' };
    }
    return storedPayers.has(dic) ? { vatPayer: true, guess: null } : { vatPayer: false, guess: 'nonPayer' };
  };
}

function guessNote(guess: 'profile' | 'nonPayer', vatPayer: boolean): string {
  if (guess === 'nonPayer') {
    return 'Na fakturách máš DIČ, ale žádné DPH, proto je přidáme jako faktury neplátce DPH. Pokud jsi plátce, nejdřív si to v Nastavení ulož.';
  }
  return `Na fakturách máš DIČ, ale žádné DPH. Podle Nastavení je přidáme jako faktury ${vatPayer ? 'plátce' : 'neplátce'} DPH.`;
}

/** The IČO the overviews take for the user's own: the saved one, else that of the newest invoice. */
function ownIco(supplier: SupplierProfile | null, invoices: Invoice[]): string {
  return compact(savedProfile({ supplier, invoices })?.party.ico ?? '');
}

function hasOtherIco(own: string) {
  return ({ supplier: { party } }: Pick<Invoice, 'supplier'>): boolean => {
    const ico = compact(party.ico);
    return own !== '' && ico !== '' && ico !== own;
  };
}

/**
 * The invoices the VAT turnover, the VAT summary and the income summary will leave out for another IČO than the one
 * the app will take for the user's own: the imported ones, and the stored ones that were counted until now. A stored one only drops out
 * when no details are saved and the newest invoice comes from the file.
 */
function otherIcoNumbers(invoices: ImportedInvoice[], stored: Invoice[], supplier: SupplierProfile | null) {
  const all = [...stored, ...invoices.map((invoice) => ({ ...invoice, id: '', savedAt: '' }))];
  const isOther = hasOtherIco(ownIco(supplier, all));
  const wasOther = hasOtherIco(ownIco(supplier, stored));
  const numbers = (list: { number: string }[]) => list.map(({ number }) => shortNumber(number));
  return {
    imported: numbers(invoices.filter(isOther)),
    stored: numbers(stored.filter((invoice) => isOther(invoice) && !wasOther(invoice))),
  };
}

/** The warning about invoices saved earlier that the import would push out of the overviews. */
export const STORED_LEFT_OUT =
  'Na těchto fakturách, které už v Invoo máš, je jiné tvoje IČO než na nejnovější faktuře ze souboru. Po importu se ' +
  'přestanou počítat do obratu pro DPH, do přehledu DPH i do příjmů pro daňové přiznání. Nejdřív proto vyplň a ulož své údaje ' +
  'v Nastavení, ať Invoo ví, které IČO platí.';

function otherIcoText(profileSaved: boolean): string {
  const leftOut = 'Nezapočítají se do obratu pro DPH, do přehledu DPH ani do příjmů pro daňové přiznání.';
  return profileSaved
    ? `Na těchto fakturách je jiné tvoje IČO než v Nastavení. ${leftOut} Pokud jsou tvoje, zkontroluj IČO v Nastavení.`
    : `Na těchto fakturách je jiné tvoje IČO než na nejnovější faktuře. ${leftOut} Zkontroluj, které IČO platí, a ulož ho v Nastavení.`;
}

// An IČO that fails its check may have been corrected on the stored invoice since: the name then tells the customer.
function isSameCustomer(imported: Party, stored: Party): boolean {
  return (
    customerKey(imported) === customerKey(stored) ||
    (hasUncheckedIco(imported) && nameKey(imported.name) === nameKey(stored.name))
  );
}

function isSameDocument(imported: ImportedInvoice, stored: Invoice): boolean {
  return (
    invoiceTotals(imported).totalCents === invoiceTotals(stored).totalCents &&
    isSameCustomer(imported.customer, stored.customer)
  );
}

/** Sorts the rows of an export into invoices to import and rows left out, each with its reason. Pure. */
export function planFakturoidImport(
  rows: readonly FakturoidRow[],
  data: InvoiceRecords & { supplier: SupplierProfile | null },
  today: string,
): FakturoidImportPlan {
  // Only what the user saved: details taken from older invoices would repeat an earlier guess as a fact.
  const profile = data.supplier;
  const whole = rows.filter((row) => row.whole);
  const vatStatus = vatStatusReader(whole, data.invoices, profile);
  const stored = new Map(data.invoices.map((invoice) => [invoice.number.trim(), invoice]));
  const seen = new Set<string>();
  const invoices: ImportedInvoice[] = [];
  const skipped = new NoteList();
  const skippedNumbers: { number: string }[] = [];
  const warnings = new NoteList();
  const notes = new NoteList();

  for (const row of rows) {
    const number = row.whole ? row.read('number') : '';
    if (number === '') {
      skipped.add(SKIP_IN_FILE.broken, `řádek ${row.line}`);
      continue;
    }
    const skip = (reason: string) => {
      skipped.add(reason, shownNumber(row, reason));
      skippedNumbers.push({ number });
    };
    const { vatPayer, guess } = vatStatus(row);
    const result = fakturoidInvoice(row, { vatPayer, profile, today });
    if ('skip' in result) {
      skip(result.skip);
      continue;
    }
    if (seen.has(number)) {
      skip(SKIP_IN_FILE.repeated);
      continue;
    }
    seen.add(number);
    const namesake = stored.get(number);
    if (namesake) {
      const same = isSameDocument(result.invoice, namesake);
      skip(same ? SKIP_IN_FILE.stored : SKIP_IN_FILE.taken);
      if (!same) {
        warnings.add(
          'Pod těmito čísly už máš v Invoo jiné faktury (jiný odběratel nebo částka). Ty z Fakturoidu nepřidáme, zkontroluj je.',
          shownNumber(row),
        );
      }
      continue;
    }
    invoices.push(result.invoice);
    for (const remark of result.remarks) {
      const { text, act } = REMARKS[remark];
      (act ? warnings : notes).add(text, shownNumber(row));
    }
    if (guess !== null) (guess === 'nonPayer' ? warnings : notes).add(guessNote(guess, vatPayer));
  }

  const otherIco = otherIcoNumbers(invoices, data.invoices, profile);
  for (const number of otherIco.imported) warnings.add(otherIcoText(profile !== null), number);
  for (const number of otherIco.stored) warnings.add(STORED_LEFT_OUT, number);
  const known = [...data.invoices, ...invoices];
  const offered = nextNumber(known, today);
  const free = nextNumber([...known, ...skippedNumbers], today);
  if (free !== offered) {
    warnings.add(`Příští faktuře dej číslo ${free}. Nižší číslo už má některá z přeskočených faktur.`);
  }
  const { added, leftOut } = mergeCustomers(data.customers, invoices);
  if (leftOut > 0) {
    notes.add(`Odběratelů je moc, ${leftOut} z nich se neuloží do seznamu odběratelů. Na fakturách zůstanou.`);
  }

  const newest = invoices.reduce<ImportedInvoice | null>(
    (best, next) => (best && compareInvoiceAge(best, next) >= 0 ? best : next),
    null,
  );
  const skippedNotes = skipped.notes();
  return {
    invoices,
    firstDate: invoices.reduce((first, { issueDate }) => (first && first <= issueDate ? first : issueDate), ''),
    lastDate: newest?.issueDate ?? '',
    totalCents: invoices.reduce((sum, invoice) => sum + invoiceTotals(invoice).totalCents, 0),
    supplier: newest?.supplier ?? null,
    newCustomers: added,
    skipped: skippedNotes,
    skippedCount: skippedNotes.reduce((sum, { numbers }) => sum + numbers.length, 0),
    warnings: warnings.notes(),
    notes: notes.notes(),
    problem: importLimitProblem(data.invoices.length, invoices.length),
  };
}
