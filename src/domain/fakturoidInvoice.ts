import { czechAccountToIban, ibanToCzechAccount, isValidIban } from '../czech/czechIban';
import { isValidDic } from '../czech/dic';
import { addDays, isIsoDate } from './dates';
import { fakturoidAmounts, SKIP_AMOUNT } from './fakturoidAmounts';
import type { FakturoidColumn, FakturoidRow } from './fakturoidExport';
import { cutText } from './importedText';
import { IMPORTED_ITEM_ID, IMPORTED_ROUNDING_TEXT } from './importedItems';
import type { ImportedInvoice } from './importedRecords';
import type { InvoiceItem, Party } from './invoice';
import { defaultAppearance } from './invoiceAppearance';
import { markDateProblem } from './invoiceMark';
import { invoiceTotals } from './invoiceTotals';
import { findInvoiceProblem, type ProblemField } from './invoiceValidation';
import { LIMITS } from './limits';
import { parseCents } from './money';
import { isBankTransfer } from './paymentMethod';
import type { SupplierProfile } from './supplierProfile';

/** What the user should know about an imported invoice. */
export type FakturoidRemark =
  | 'advanceDue'
  | 'advancePaid'
  | 'taxDocument'
  | 'rate'
  | 'status'
  | 'uncollectible'
  | 'date'
  | 'symbol'
  | 'subject'
  | 'account'
  | 'accountConflict';

export type FakturoidResult = { invoice: ImportedInvoice; remarks: FakturoidRemark[] } | { skip: string };

export interface FakturoidContext {
  /** Whether the supplier of this row pays VAT. */
  vatPayer: boolean;
  profile: SupplierProfile | null;
  today: string;
}

export const SKIP_ROW = {
  proforma: 'Zálohové faktury',
  unknownWord: 'Doklady, u kterých nejde poznat, jestli jde o běžnou fakturu',
  cancelled: 'Stornované faktury',
  currency: 'Faktury v jiné měně než v korunách',
  issueDate: 'Faktury bez platného data vystavení',
  taxDate: 'Faktury bez platného data zdanitelného plnění',
  dueDate: 'Faktury bez platného data splatnosti',
  supplier: 'Faktury, na kterých chybí tvoje jméno, adresa nebo IČO',
  customer: 'Faktury bez názvu odběratele',
  tooLong: 'Faktury s příliš dlouhým textem',
  amount: 'Faktury s příliš vysokou částkou',
  other: 'Faktury s údaji, které Invoo neumí uložit',
} as const;

const SKIP_FIELD: Partial<Record<ProblemField, string>> = {
  supplier: SKIP_ROW.supplier,
  customerName: SKIP_ROW.customer,
  customer: SKIP_ROW.tooLong,
  number: SKIP_ROW.tooLong,
  item: SKIP_ROW.amount,
  dueDate: SKIP_ROW.dueDate,
};

const WORDS = new Map([
  ['', false],
  ['false', false],
  ['no', false],
  ['ne', false],
  ['0', false],
  ['true', true],
  ['yes', true],
  ['ano', true],
  ['1', true],
]);
const CZECH = new Set(['', 'cz', 'cze', 'čr', 'česko', 'česká republika', 'czechia', 'czech republic']);
// Payment methods as the public API v3 documentation names them; the older `bank_transfer` too.
const METHODS = new Map([
  ['bank', 'Převodem'],
  ['bank_transfer', 'Převodem'],
  ['cash', 'Hotově'],
  ['card', 'Kartou'],
  ['cod', 'Dobírkou'],
  ['paypal', 'PayPal'],
]);
const KNOWN_STATUSES = new Set(['', 'open', 'sent', 'overdue', 'paid', 'uncollectible']);
const CANCELLED = /^(cancell?ed|storno|zru[sš])/i;
const BANK_METHODS = new Set(['', 'bank', 'bank_transfer']);
const MAX_DUE_DAYS = 3650;

const compact = (text: string) => text.replace(/\s/g, '');

/** "true" / "ano" / "1"…, blank being false; undefined for a word that is none of them. */
export function fakturoidFlag(text: string): boolean | undefined {
  return WORDS.get(text.toLowerCase());
}

function readParty(row: FakturoidRow, side: 'your' | 'client'): Party {
  const read = (field: 'name' | 'street' | 'street2' | 'city' | 'zip' | 'registration no' | 'vat no') =>
    row.read(`${side} ${field}` as FakturoidColumn);
  return {
    name: read('name'),
    street: [read('street'), read('street2')].filter(Boolean).join(', '),
    city: read('city'),
    zip: read('zip'),
    ico: compact(read('registration no')),
    dic: compact(read('vat no')),
  };
}

function readCustomer(row: FakturoidRow): Party {
  const party = readParty(row, 'client');
  const country = row.read('client country');
  if (CZECH.has(country.toLowerCase())) return party;
  return { ...party, city: [party.city, country].filter(Boolean).join(', ') };
}

function readDueDate(row: FakturoidRow, issueDate: string): string {
  const dueDate = row.read('due on');
  if (dueDate !== '') return dueDate;
  const days = row.read('due');
  return /^\d{1,4}$/.test(days) && Number(days) <= MAX_DUE_DAYS ? addDays(issueDate, Number(days)) : '';
}

/** The account to print, and what speaks against a QR payment to it. */
function readAccount(row: FakturoidRow): { bankAccount: string; doubt: 'account' | 'accountConflict' | null } {
  const written = row.read('bank account');
  const ibanText = row.read('iban');
  const iban = compact(ibanText).toUpperCase();
  const own = czechAccountToIban(written);
  const bankAccount = ibanToCzechAccount(own ?? iban);
  if (bankAccount === null) {
    const text = written || (ibanText.length <= LIMITS.text ? ibanText : '');
    return { bankAccount: text, doubt: text === '' ? null : 'account' };
  }
  const conflict = own !== null && own !== iban && isValidIban(iban);
  return { bankAccount, doubt: conflict ? 'accountConflict' : null };
}

function readMethod(row: FakturoidRow): { paymentMethod: string; byBank: boolean } {
  const method = row.read('payment method').toLowerCase();
  const human = row.read('payment method human');
  return {
    paymentMethod: cutText(human, LIMITS.text) || (METHODS.get(method) ?? ''),
    byBank: BANK_METHODS.has(method) || isBankTransfer(human),
  };
}

/** Everything that rules the row out before its amounts and fields are read. */
function skipKind(row: FakturoidRow): string | null {
  const flags = [row.read('proforma'), row.read('partial proforma')].map(fakturoidFlag);
  if (flags.includes(true)) return SKIP_ROW.proforma;
  if (flags.includes(undefined) || fakturoidFlag(row.read('transferred tax liability')) === undefined) {
    return SKIP_ROW.unknownWord;
  }
  if (row.read('cancelled at') !== '' || CANCELLED.test(row.read('status'))) return SKIP_ROW.cancelled;
  if (row.read('currency').toUpperCase() !== 'CZK') return SKIP_ROW.currency;
  const issueDate = row.read('issued on');
  if (!isIsoDate(issueDate) || issueDate < '2000-01-01' || issueDate > '2099-12-31') return SKIP_ROW.issueDate;
  return null;
}

/**
 * One row as an invoice with a single line for the whole document (the export has no items), or the reason it cannot be
 * one. An invoice is only returned when Invoo computes exactly the total of the document.
 */
export function fakturoidInvoice(row: FakturoidRow, context: FakturoidContext): FakturoidResult {
  const skip = skipKind(row);
  if (skip !== null) return { skip };

  const { vatPayer, profile, today } = context;
  const remarks = new Set<FakturoidRemark>();
  const number = row.read('number');
  const issueDate = row.read('issued on');
  const taxDate = row.read('taxable fulfillment due');
  if (vatPayer && !isIsoDate(taxDate)) return { skip: SKIP_ROW.taxDate };
  const customer = readCustomer(row);
  const amounts = fakturoidAmounts({
    subtotal: row.read('subtotal'),
    total: row.read('total'),
    rounding: row.read('rounding adjustment'),
    vat: row.read('vat'),
    reverseCharge: fakturoidFlag(row.read('transferred tax liability')) === true,
    vatPayer,
    czechCustomer: isValidDic(customer.dic),
    taxDate,
  });
  if ('skip' in amounts) return amounts;

  const markDate = (column: 'paid on' | 'sent at' | 'reminder sent at'): string | null => {
    const text = row.read(column);
    if (text === '') return null;
    // "Sent at" may carry a time after the date.
    const date = text.slice(0, 10);
    if (markDateProblem(date, today) === null) return date;
    remarks.add('date');
    return null;
  };

  const subject = row.read('subject') || `Souhrn faktury ${number}`;
  const description = cutText(subject, LIMITS.text);
  if (description !== subject) remarks.add('subject');
  const line = (id: string, text: string, unitPriceCents: number, vatRate: InvoiceItem['vatRate']): InvoiceItem => ({
    id,
    description: text,
    quantity: '1',
    unit: '',
    unitPriceCents,
    vatRate,
  });
  const { baseCents, withVatCents, vatRate } = amounts;
  const items = [line(IMPORTED_ITEM_ID.summary, description, withVatCents ?? baseCents, vatRate)];
  if (amounts.roundingCents !== 0)
    items.push(line(IMPORTED_ITEM_ID.rounding, IMPORTED_ROUNDING_TEXT, amounts.roundingCents, 0));

  const symbol = compact(row.read('variable symbol'));
  const variableSymbol = /^\d{0,10}$/.test(symbol) ? symbol : '';
  if (variableSymbol !== symbol) remarks.add('symbol');

  const status = row.read('status').toLowerCase();
  const paid = status === 'paid' || row.read('paid on') !== '';
  if (!paid && status === 'uncollectible') remarks.add('uncollectible');
  if (!paid && !KNOWN_STATUSES.has(status)) remarks.add('status');
  if (amounts.unconfirmedRate) remarks.add('rate');
  // What is left to pay after a deducted advance, not what the customer still owes: normally equal to the total.
  const totalCents = parseCents(row.read('total'));
  const remainingCents = parseCents(row.read('remaining amount'));
  const advance = remainingCents !== null && remainingCents !== totalCents;
  if (advance && !paid) remarks.add('advanceDue');
  // Nothing left on a paid invoice says nothing about an advance.
  if (advance && paid && remainingCents !== 0) remarks.add('advancePaid');
  const taxDocument = fakturoidFlag(row.read('tax document'));
  if (taxDocument === undefined || (taxDocument && row.read('related') !== '')) remarks.add('taxDocument');

  const party = readParty(row, 'your');
  const { bankAccount, doubt } = readAccount(row);
  if (doubt) remarks.add(doubt);
  const { paymentMethod, byBank } = readMethod(row);
  const ownLook = profile !== null && party.ico !== '' && compact(profile.party.ico) === party.ico;
  const invoice: ImportedInvoice = {
    number,
    issueDate,
    dueDate: readDueDate(row, issueDate),
    taxableSupplyDate: isIsoDate(taxDate) ? taxDate : issueDate,
    variableSymbol,
    supplier: { party, vatPayer, email: '', registryNote: '', bankAccount },
    // The footer says the invoice was issued in Invoo, which this one was not.
    appearance: { ...(ownLook ? profile.appearance : defaultAppearance()), brandFooter: false },
    customer,
    items,
    ...(withVatCents === undefined ? {} : { pricesWithVat: true }),
    note: '',
    paymentMethod,
    showQr: bankAccount !== '' && doubt === null && byBank && !(advance && !paid),
    paid,
    paidAt: markDate('paid on'),
    sentAt: markDate('sent at'),
    remindedAt: markDate('reminder sent at'),
  };

  const problem = findInvoiceProblem({ ...invoice, id: '', savedAt: '' });
  if (problem) return { skip: SKIP_FIELD[problem.field] ?? SKIP_ROW.other };
  // The gate above leaves the supplier's texts to the form, which bounds them; stored data must keep the bound too.
  if ([...Object.values<string>({ ...party }), bankAccount].some((text) => text.length > LIMITS.text)) {
    return { skip: SKIP_ROW.tooLong };
  }
  if (invoiceTotals(invoice).totalCents !== totalCents) return { skip: SKIP_AMOUNT.mixed };
  return { invoice, remarks: [...remarks] };
}
