import { creditsOf } from './creditBalance';
import { formatCzechDate, isIsoDate } from './dates';
import { IMPORTED_ITEM_ID, IMPORTED_ROUNDING_TEXT, importedRoundingCents } from './importedItems';
import { cutText } from './importedText';
import { VAT_TREATMENTS, type CreditOrigin, type Invoice, type InvoiceItem, type VatTreatment } from './invoice';
import { nextCreditNumber, uniqueInvoiceId } from './invoiceNumber';
import { compareInvoiceNumbers } from './invoiceSort';
import { filledItems, hasPricesWithVat, invoiceTotals, rateVatCents } from './invoiceTotals';
import { findInvoiceProblem } from './invoiceValidation';
import { LIMITS } from './limits';
import { formatCzk } from './money';
import type { InvoiceBook } from './newInvoice';
import { saveProblem, type InvoiceRecords } from './records';
import { completeSupplierSnapshot } from './supplierProfile';
import { enteredCents, taxGroups, type TaxGroup } from './taxGroups';
import { asksToCheckZero } from './uncheckedZero';
import { vatLabel } from './vatTreatment';

/** A positive part of the price to take back, as the invoice states its prices; a non-payer's has the treatment 0. */
export interface CreditAmount {
  treatment: VatTreatment;
  cents: number;
}

export interface CreditRequest {
  originalId: string;
  number: string;
  issueDate: string;
  /** The day of § 42(3) of Act 235/2004 Sb., when the reason for the correction arose; the DUZP of the credit note. */
  correctionDate: string;
  reason: string;
  /** `rest`: all that earlier credit notes left, so the whole invoice when there is none. */
  amounts: 'rest' | CreditAmount[];
}

/** The stored data a credit note is checked against and added to. */
export type CreditBook = InvoiceRecords & InvoiceBook;

export type CreditField = 'original' | 'number' | 'issueDate' | 'correctionDate' | 'reason' | 'amount';

export interface CreditProblem {
  message: string;
  field: CreditField;
}

/** What is left of one group; `enteredCents` is its sum as the invoice states its prices, so as a credit is asked for. */
export interface RemainingGroup extends TaxGroup {
  enteredCents: number;
}

/** What is left to take back. The rounding of an import is no supply, so it is not in the groups. */
export interface RemainingCredit {
  /** Only the ones with something left. */
  groups: RemainingGroup[];
  roundingCents: number;
  totalCents: number;
}

/** The reasons offered for the whole invoice and for a part of it. */
export const CREDIT_REASON = { rest: 'Zrušení faktury', part: 'Snížení ceny' } as const;

const ORIGINAL_GONE = 'Původní faktura už mezi uloženými není, nejspíš ji mezitím smazala jiná záložka.';
const CHANGED = 'Faktura se mezitím změnila, zkontroluj dobropis znovu.';

/** § 42(8) of Act 235/2004 Sb.: the last year to correct in, counted from the year of the DUZP. */
const CORRECTION_YEARS = 7;

const later = (a: string, b: string) => (a > b ? a : b);
const sum = (cents: readonly number[]) => cents.reduce((total, value) => total + value, 0);

/** The prefilled request for the rest of the invoice. An invoice dated ahead moves the days with it. */
export function creditRequest(original: Invoice, data: InvoiceBook, today: string): CreditRequest {
  const issueDate = later(today, original.issueDate);
  return {
    originalId: original.id,
    number: nextCreditNumber(data.invoices, issueDate),
    issueDate,
    correctionDate: later(today, original.taxableSupplyDate),
    reason: CREDIT_REASON.rest,
    amounts: 'rest',
  };
}

function supplyGroups(invoice: Invoice): TaxGroup[] {
  const roundingCents = importedRoundingCents(invoice);
  return taxGroups(invoice).map((group) =>
    group.treatment === 0 ? { ...group, baseCents: group.baseCents - roundingCents } : group,
  );
}

export function remainingToCredit(original: Invoice, invoices: readonly Invoice[]): RemainingCredit {
  // The figures of a credit note are negative, so adding every document up gives what is left.
  const documents = [original, ...creditsOf(invoices, original.id)];
  const supplies = documents.flatMap(supplyGroups);
  const withVat = hasPricesWithVat(original);
  const groups = VAT_TREATMENTS.flatMap((treatment): RemainingGroup[] => {
    const same = supplies.filter((group) => group.treatment === treatment);
    const baseCents = sum(same.map((group) => group.baseCents));
    const vatCents = sum(same.map((group) => group.vatCents));
    if (baseCents === 0 && vatCents === 0) return [];
    const group = { treatment, baseCents, vatCents };
    return [{ ...group, enteredCents: enteredCents(group, withVat) }];
  });
  return {
    groups,
    roundingCents: sum(documents.map((invoice) => importedRoundingCents(invoice))),
    totalCents: sum(documents.map((invoice) => invoiceTotals(invoice).totalCents)),
  };
}

const askedCents = (amounts: readonly CreditAmount[], treatment: VatTreatment) =>
  sum(amounts.filter((amount) => amount.treatment === treatment).map(({ cents }) => cents));

/** Asking for all of every positive group means the rest: what would be left is negative or a rounding, never owed. */
function takesRest(amounts: CreditRequest['amounts'], { groups }: RemainingCredit): boolean {
  if (amounts === 'rest') return true;
  return groups.every((group) => askedCents(amounts, group.treatment) === Math.max(0, group.enteredCents));
}

const computedVatCents = (treatment: VatTreatment, cents: number, withVat: boolean) =>
  treatment === 'reverseCharge' ? 0 : rateVatCents(cents, treatment, withVat);

/** The group that uses a rate up takes all the VAT left, so the credits add up to the VAT of the invoice. */
function takenVatCents(left: RemainingGroup, cents: number, withVat: boolean): number {
  if (cents === left.enteredCents) return left.vatCents;
  const computed = computedVatCents(left.treatment, cents, withVat);
  // Taken out of the amount, a VAT too low would leave more for the base than there is.
  const least = withVat ? cents - left.baseCents : computed;
  return Math.min(Math.max(computed, least), left.vatCents);
}

const ROW_ID = { 21: 'dobropis-21', 12: 'dobropis-12', 0: 'dobropis-0', reverseCharge: 'dobropis-pdp' } as const;

interface CreditContent extends Pick<Invoice, 'items' | 'discount'> {
  vatCents?: CreditOrigin['vatCents'];
}

/** The first credit of the whole invoice repeats its rows; any other one has a row for each VAT treatment. */
function creditContent(original: Invoice, invoices: readonly Invoice[], amounts: CreditRequest['amounts']) {
  const left = remainingToCredit(original, invoices);
  const rest = takesRest(amounts, left);
  if (rest && creditsOf(invoices, original.id).length === 0) {
    const whole: CreditContent = {
      items: filledItems(original.items),
      ...(original.discount ? { discount: original.discount } : {}),
    };
    return whole;
  }
  const withVat = hasPricesWithVat(original);
  const taken = left.groups.flatMap((group): (CreditAmount & { vatCents: number })[] => {
    const { treatment } = group;
    const cents = amounts === 'rest' || rest ? group.enteredCents : askedCents(amounts, treatment);
    return cents === 0 ? [] : [{ treatment, cents, vatCents: takenVatCents(group, cents, withVat) }];
  });
  const row = (id: string, description: string, unitPriceCents: number, vatRate: VatTreatment): InvoiceItem => ({
    id,
    description,
    quantity: '1',
    unit: '',
    unitPriceCents,
    vatRate,
  });
  const text = cutText(`Snížení ceny podle faktury ${original.number}`, LIMITS.text);
  const items = taken.map(({ treatment, cents }) => row(ROW_ID[treatment], text, cents, treatment));
  if (rest && left.roundingCents !== 0) {
    items.push(row(IMPORTED_ITEM_ID.rounding, IMPORTED_ROUNDING_TEXT, left.roundingCents, 0));
  }
  const corrected: NonNullable<CreditOrigin['vatCents']> = {};
  for (const { treatment, cents, vatCents } of taken) {
    if (treatment === 21 || treatment === 12) {
      if (vatCents !== computedVatCents(treatment, cents, withVat)) corrected[treatment] = vatCents;
    }
  }
  const part: CreditContent = { items, ...(Object.keys(corrected).length > 0 ? { vatCents: corrected } : {}) };
  return part;
}

/**
 * An id no document has and no credit note refers to: one whose invoice is missing would otherwise become a credit of
 * this credit note, which the reader refuses together with all the data.
 */
function freeCreditId(number: string, invoices: readonly Invoice[]): string {
  const taken = invoices.flatMap(({ id, creditOf }) => (creditOf ? [id, creditOf.id] : [id]));
  return uniqueInvoiceId(number, new Set(taken));
}

/**
 * The credit note as it would be issued, for the preview too: it does not check the request (see findCreditProblem)
 * and throws only when the invoice is gone. The supplier is the one on the invoice, never the current profile.
 */
export function buildCreditNote(data: InvoiceBook, request: CreditRequest): Invoice {
  const original = data.invoices.find(({ id }) => id === request.originalId);
  if (!original) throw new Error(ORIGINAL_GONE);
  const { items, discount, vatCents } = creditContent(original, data.invoices, request.amounts);
  return structuredClone({
    id: freeCreditId(request.number, data.invoices),
    number: request.number.trim(),
    issueDate: request.issueDate,
    dueDate: '',
    taxableSupplyDate: request.correctionDate,
    variableSymbol: original.variableSymbol,
    supplier: completeSupplierSnapshot(original.supplier, data.supplier),
    appearance: original.appearance,
    customer: original.customer,
    items,
    ...(discount ? { discount } : {}),
    ...(hasPricesWithVat(original) ? { pricesWithVat: true as const } : {}),
    note: '',
    paymentMethod: '',
    showQr: false,
    paid: false,
    paidAt: null,
    sentAt: null,
    remindedAt: null,
    savedAt: '',
    creditOf: {
      id: original.id,
      number: original.number,
      issueDate: original.issueDate,
      taxableSupplyDate: original.taxableSupplyDate,
      reason: request.reason.trim(),
      refund: original.paid,
      ...(vatCents ? { vatCents } : {}),
    },
  });
}

function originalProblem(original: Invoice, data: InvoiceBook): string | null {
  if (original.creditOf) {
    return `K dobropisu nejde vystavit další dobropis. Vystav ho z faktury ${original.creditOf.number}.`;
  }
  const problem = findInvoiceProblem({
    ...original,
    supplier: completeSupplierSnapshot(original.supplier, data.supplier),
  });
  if (problem?.field === 'supplier') {
    return 'Na faktuře chybí tvoje údaje. Doplň je v Nastavení a pak dobropis vystav znovu.';
  }
  if (problem?.field === 'total') return 'Dobropis jde vystavit jen k faktuře s kladnou částkou.';
  const fix = 'Otevři fakturu přes Upravit, oprav to a ulož ji. Pak dobropis vystav znovu.';
  if (problem) return `Faktura není v pořádku: ${problem.message} ${fix}`;
  if (asksToCheckZero(original)) return `U některých položek faktury není potvrzená sazba 0 %. ${fix}`;
  if (creditsOf(data.invoices, original.id).length >= LIMITS.creditsPerInvoice) {
    return `K jedné faktuře jde vystavit nejvýš ${LIMITS.creditsPerInvoice} dobropisů. Smaž některý a vystav místo něj jeden na vyšší částku.`;
  }
  if (remainingToCredit(original, data.invoices).totalCents <= 0) {
    return 'Na faktuře už nic nezbývá, dobropisy ji zrušily celou.';
  }
  return null;
}

// Until the invoice is paid nothing goes back, so its messages speak of lowering the price.
function tooMuch(treatment: VatTreatment, maxCents: number, original: Invoice): string {
  const { paid, supplier } = original;
  const max = `${paid ? '' : 'o '}${formatCzk(maxCents)}`;
  const can = paid ? 'vrátit' : 'snížit';
  if (!supplier.vatPayer) return `${paid ? 'Vrátit' : 'Snížit'} jde nejvýš ${max}.`;
  if (treatment === 'reverseCharge') {
    return `${paid ? 'Z' : 'U'} položek, u kterých daň odvádí zákazník, jde ${can} nejvýš ${max}.`;
  }
  return `V sazbě ${vatLabel(treatment)} jde ${can} nejvýš ${max} ${hasPricesWithVat(original) ? 'včetně' : 'bez'} DPH.`;
}

function amountProblem(original: Invoice, data: InvoiceBook, request: CreditRequest): string | null {
  const { amounts } = request;
  const left = remainingToCredit(original, data.invoices);
  if (amounts !== 'rest') {
    if (!amounts.every(({ cents }) => Number.isSafeInteger(cents) && cents >= 0)) {
      return 'Zadej částku jako kladné číslo, třeba 500.';
    }
    for (const treatment of VAT_TREATMENTS) {
      const group = left.groups.find((g) => g.treatment === treatment);
      const maxCents = Math.max(0, group?.enteredCents ?? 0);
      if (askedCents(amounts, treatment) > maxCents) return tooMuch(treatment, maxCents, original);
    }
  }
  const credit = buildCreditNote(data, request);
  // Above these limits the stored data would not load again.
  if (credit.items.some((item) => Math.abs(item.unitPriceCents) > LIMITS.unitPriceCents)) {
    const max = formatCzk(LIMITS.unitPriceCents);
    return original.paid
      ? `V jedné sazbě jde najednou vrátit nejvýš ${max}. Zbytek vrať dalším dobropisem.`
      : `V jedné sazbě jde najednou snížit nejvýš o ${max}. Zbytek sniž dalším dobropisem.`;
  }
  const { rates } = invoiceTotals({ ...credit, creditOf: undefined });
  const corrected = credit.creditOf?.vatCents ?? {};
  const tooFar = rates.some(
    ({ rate, vatCents }) => rate !== 0 && Math.abs((corrected[rate] ?? vatCents) - vatCents) > LIMITS.creditVatCents,
  );
  if (tooFar) return 'DPH dřívějších dobropisů neodpovídá faktuře. Smaž je a vystav je znovu.';
  const creditedCents = 0 - invoiceTotals(credit).totalCents;
  if (creditedCents <= 0) {
    return original.paid ? 'Zadej, kolik chceš vrátit.' : 'Zadej, o kolik chceš fakturu snížit.';
  }
  // Next to a negative row or rounding, a part within every rate may still take back more than the invoice asks for.
  if (!takesRest(amounts, left) && creditedCents >= left.totalCents) {
    const no = original.paid ? 'Tolik už z faktury vrátit nejde.' : 'O tolik už fakturu snížit nejde.';
    return `${no} Zadej menší částku, nebo zruš všechno, co z ní zbývá.`;
  }
  return null;
}

function reasonProblem(reason: string): string | null {
  const text = reason.trim();
  if (text === '') return `Napiš důvod, třeba „${CREDIT_REASON.rest}“.`;
  return text.length > LIMITS.text ? `Důvod může mít nejvýš ${LIMITS.text} znaků.` : null;
}

function numberProblem(text: string, invoices: readonly Invoice[]): string | null {
  const number = text.trim();
  if (number === '') return 'Doplň číslo dobropisu.';
  if (number.length > LIMITS.text) return 'Číslo dobropisu je příliš dlouhé.';
  const taken = invoices.some((invoice) => invoice.number.trim() === number);
  return taken ? `Doklad s číslem ${number} už existuje. Zvol jiné číslo.` : null;
}

function issueDateProblem(date: string, original: Invoice): string | null {
  if (!isIsoDate(date)) return 'Zadej platné datum vystavení.';
  if (date >= original.issueDate) return null;
  return `Dobropis nemůže mít dřívější datum než faktura (${formatCzechDate(original.issueDate)}).`;
}

function correctionDateProblem(date: string, { taxableSupplyDate, supplier }: Invoice): string | null {
  if (!isIsoDate(date)) return 'Zadej platné datum opravy.';
  if (date < taxableSupplyDate) {
    return `Datum opravy nemůže být dřív než datum zdanitelného plnění faktury (${formatCzechDate(taxableSupplyDate)}).`;
  }
  const lastYear = Number(taxableSupplyDate.slice(0, 4)) + CORRECTION_YEARS;
  if (!supplier.vatPayer || Number(date.slice(0, 4)) <= lastYear) return null;
  return `DPH na téhle faktuře šlo opravit jen do konce roku ${lastYear}.`;
}

/** The first reason the credit note cannot be issued, with the field to point at; null when it can. */
export function findCreditProblem(data: CreditBook, request: CreditRequest): CreditProblem | null {
  const original = data.invoices.find(({ id }) => id === request.originalId);
  if (!original) return { message: ORIGINAL_GONE, field: 'original' };
  const checks: [CreditField, () => string | null][] = [
    ['original', () => originalProblem(original, data)],
    ['amount', () => amountProblem(original, data, request)],
    ['reason', () => reasonProblem(request.reason)],
    ['number', () => numberProblem(request.number, data.invoices)],
    // The number is free by now, so this is the limit of documents.
    ['original', () => saveProblem(data, buildCreditNote(data, request), true)],
    ['issueDate', () => issueDateProblem(request.issueDate, original)],
    ['correctionDate', () => correctionDateProblem(request.correctionDate, original)],
  ];
  for (const [field, check] of checks) {
    const message = check();
    if (message !== null) return { message, field };
  }
  return null;
}

/**
 * Adds the credit note, built again from the data as it is now, or throws the Czech reason. `expectedTotalCents` is
 * the (negative) total of the preview the user confirmed: another tab may have changed or credited the invoice since.
 * Saved customers and items stay as they are.
 */
export function issueCreditNote<T extends CreditBook>(
  data: T,
  request: CreditRequest,
  expectedTotalCents: number,
  now: string,
): T {
  const problem = findCreditProblem(data, request);
  if (problem) throw new Error(problem.message);
  const credit = { ...buildCreditNote(data, request), savedAt: now };
  if (invoiceTotals(credit).totalCents !== expectedTotalCents) throw new Error(CHANGED);
  return {
    ...data,
    invoices: [...data.invoices, credit].sort((a, b) => compareInvoiceNumbers(b.number, a.number)),
  };
}
