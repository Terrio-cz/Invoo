import { isIsoDate } from '../domain/dates';
import type { Discount } from '../domain/discount';
import {
  isCreditNote,
  type CatalogItem,
  type CreditOrigin,
  type Invoice,
  type InvoiceItem,
  type Party,
  type SupplierSnapshot,
  type VatTreatment,
} from '../domain/invoice';
import { defaultAppearance, isAccent, isTemplateId, type InvoiceAppearance } from '../domain/invoiceAppearance';
import {
  invoiceTotals,
  isInvoiceDiscountTooHigh,
  isItemDiscountTooHigh,
  lineBeforeDiscountCents,
} from '../domain/invoiceTotals';
import { FILE_TOO_LARGE, LIMITS } from '../domain/limits';
import { isLogoDataUrl } from '../domain/logoImage';
import { LOGO_ID, pruneLogos, type StoredLogo } from '../domain/logos';
import { parseQuantity } from '../domain/money';
import type { SupplierProfile } from '../domain/supplierProfile';
import { CURRENT_VERSION, type AppData } from './appData';
import { parseAppDataV1 } from './appDataV1';
import { migrateV1 } from './migrateV1';
import {
  asRecord,
  invalidData,
  isRecord,
  own,
  readArray,
  readBoolean,
  readInteger,
  readString,
  type JsonRecord,
} from './untrustedJson';

const ID = /^[A-Za-z0-9-]{1,64}$/;
const NOT_INVOO = 'Soubor není záloha Invoo.';
const NEWER_INVOO = 'Záloha je z novější verze Invoo. Načti novou verzi aplikace a zkus to znovu.';

const DATA_VERSIONS = [2, 3, 4, 5, 6, 7, 8] as const;
type DataVersion = (typeof DATA_VERSIONS)[number];

/** The version of the data an invoice is read from (1 is migrated first), or the stored draft, which names none. */
type InvoiceSource = DataVersion | 'draft';

/** Whether the source may hold what version `added` brought; a draft is always read as the current version. */
const since = (source: InvoiceSource, added: DataVersion) => source === 'draft' || source >= added;

/** The look of an invoice or profile: required (since v3), always the default (v2), the default when missing (draft). */
type AppearanceMode = 'required' | 'default' | 'optional';

function appearanceMode(source: InvoiceSource): AppearanceMode {
  if (source === 'draft') return 'optional';
  return source === 2 ? 'default' : 'required';
}

function matching(record: JsonRecord, key: string, path: string, pattern: RegExp): string {
  const value = readString(record, key, path, LIMITS.text);
  return pattern.test(value) ? value : invalidData(`${path}, ${key}`);
}

function readDate(record: JsonRecord, key: string, path: string): string {
  const value = readString(record, key, path, 10);
  return value === '' || isIsoDate(value) ? value : invalidData(`${path}, ${key}`);
}

function readNullableDate(record: JsonRecord, key: string, path: string): string | null {
  return own(record, key) === null ? null : readDate(record, key, path);
}

/** The day of a user's mark: missing (before version 4) or null when not marked, else a real date, never ''. */
function readMarkDate(record: JsonRecord, key: string, path: string): string | null {
  if (own(record, key) === undefined) return null;
  const date = readNullableDate(record, key, path);
  return date === '' ? invalidData(`${path}, ${key}`) : date;
}

// No older Invoo writes the reverse charge, so in its data the value is damage, not a mark.
const hasReverseCharge = (source: InvoiceSource) => since(source, 6);

function readVatRate(record: JsonRecord, path: string, source: InvoiceSource): VatTreatment {
  const value = own(record, 'vatRate');
  if (value === 'reverseCharge' && hasReverseCharge(source)) return value;
  return value === 0 || value === 12 || value === 21 ? value : invalidData(`${path}, vatRate`);
}

function readParty(value: unknown, path: string): Party {
  const r = asRecord(value, path);
  const text = (key: string) => readString(r, key, path, LIMITS.text);
  return {
    name: text('name'),
    street: text('street'),
    city: text('city'),
    zip: text('zip'),
    ico: text('ico'),
    dic: text('dic'),
  };
}

function readAppearance(record: JsonRecord, path: string, mode: AppearanceMode): InvoiceAppearance {
  const value = own(record, 'appearance');
  if (mode === 'default' || (mode === 'optional' && value === undefined)) return defaultAppearance();
  const at = `${path}, vzhled`;
  const r = asRecord(value, at);
  const template = own(r, 'template');
  const accent = own(r, 'accent');
  const logoId = own(r, 'logoId');
  return {
    template: isTemplateId(template) ? template : invalidData(`${at}, template`),
    accent: accent === null || isAccent(accent) ? accent : invalidData(`${at}, accent`),
    logoId:
      logoId === null || (typeof logoId === 'string' && LOGO_ID.test(logoId)) ? logoId : invalidData(`${at}, logoId`),
    brandFooter: readBoolean(r, 'brandFooter', at),
  };
}

function readProfile(value: unknown, mode: AppearanceMode): SupplierProfile {
  const path = 'profil dodavatele';
  const r = asRecord(value, path);
  return {
    party: readParty(own(r, 'party'), path),
    vatPayer: readBoolean(r, 'vatPayer', path),
    email: readString(r, 'email', path, LIMITS.text),
    registryNote: readString(r, 'registryNote', path, LIMITS.registryNote),
    accountPrefix: matching(r, 'accountPrefix', path, /^\d{0,6}$/),
    accountNumber: matching(r, 'accountNumber', path, /^\d{0,10}$/),
    bankCode: matching(r, 'bankCode', path, /^\d{0,4}$/),
    appearance: readAppearance(r, path, mode),
  };
}

function readSnapshot(value: unknown, path: string): SupplierSnapshot {
  const r = asRecord(value, path);
  return {
    party: readParty(own(r, 'party'), path),
    vatPayer: readBoolean(r, 'vatPayer', path),
    email: readString(r, 'email', path, LIMITS.text),
    registryNote: readString(r, 'registryNote', path, LIMITS.registryNote),
    bankAccount: readString(r, 'bankAccount', path, LIMITS.text),
  };
}

function readQuantity(record: JsonRecord, path: string): string {
  const value = readString(record, 'quantity', path, 30);
  const canonical = parseQuantity(value);
  if (canonical !== value || Math.abs(Number(value)) > LIMITS.quantity) return invalidData(`${path}, quantity`);
  return value;
}

/** A discount, rebuilt field by field; none when the key is missing, never null or zero. */
function readDiscount(record: JsonRecord, path: string): Discount | undefined {
  const value = own(record, 'discount');
  if (value === undefined) return undefined;
  const at = `${path}, sleva`;
  const r = asRecord(value, at);
  const positive = (key: string, max: number) => {
    const number = readInteger(r, key, at, max);
    return number > 0 ? number : invalidData(`${at}, ${key}`);
  };
  switch (own(r, 'kind')) {
    case 'percent':
      return { kind: 'percent', basisPoints: positive('basisPoints', 10_000) };
    case 'amount':
      return { kind: 'amount', cents: positive('cents', LIMITS.lineCents) };
    default:
      return invalidData(`${at}, kind`);
  }
}

// Before version 5 a `discount` key meant nothing; reading it there would change the total of an issued invoice.
const hasDiscounts = (source: InvoiceSource) => since(source, 5);

/** Whether prices include VAT; the key is `true` or missing. Before version 8 it meant nothing, like `discount` above. */
function readPricesWithVat(record: JsonRecord, path: string, source: InvoiceSource): boolean {
  const value = since(source, 8) ? own(record, 'pricesWithVat') : undefined;
  if (value === undefined) return false;
  return value === true ? value : invalidData(`${path}, pricesWithVat`);
}

function readItem(value: unknown, path: string, source: InvoiceSource): InvoiceItem {
  const r = asRecord(value, path);
  const item: InvoiceItem = {
    id: matching(r, 'id', path, ID),
    description: readString(r, 'description', path, LIMITS.text),
    quantity: readQuantity(r, path),
    unit: readString(r, 'unit', path, LIMITS.text),
    unitPriceCents: readInteger(
      r,
      'unitPriceCents',
      path,
      source === 'draft' ? LIMITS.lineCents : LIMITS.unitPriceCents,
    ),
    vatRate: readVatRate(r, path, source),
  };
  if (own(r, 'legacyLineCents') !== undefined) {
    item.legacyLineCents = readInteger(r, 'legacyLineCents', path, LIMITS.lineCents);
  }
  const discount = hasDiscounts(source) ? readDiscount(r, path) : undefined;
  if (discount) item.discount = discount;
  if (source === 'draft') return item;
  if (Math.abs(lineBeforeDiscountCents(item)) > LIMITS.lineCents) return invalidData(`${path}, částka`);
  if (isItemDiscountTooHigh(item)) return invalidData(`${path}, sleva`);
  return item;
}

/** A non-payer cannot use the reverse charge, and saveInvoice never stores it for one. */
function rejectNonPayerReverseCharge({ supplier, items }: Invoice, path: string): void {
  const marked = items.findIndex((item) => item.vatRate === 'reverseCharge');
  if (!supplier.vatPayer && marked >= 0) invalidData(`${path}, položka ${marked + 1}, vatRate`);
}

/** VAT of a credit note's rates, each one the document has and within the rounding of its credits. */
function readCreditVat(record: JsonRecord, path: string, invoice: Invoice): CreditOrigin['vatCents'] {
  const value = own(record, 'vatCents');
  if (value === undefined) return undefined;
  const at = `${path}, vatCents`;
  const r = asRecord(value, at);
  const { rates } = invoiceTotals(invoice);
  const vatCents: NonNullable<CreditOrigin['vatCents']> = {};
  for (const key of Object.keys(r)) {
    const computed = rates.find(({ rate }) => String(rate) === key);
    if (!computed || computed.rate === 0) return invalidData(at);
    const cents = readInteger(r, key, at, Number.MAX_SAFE_INTEGER);
    if (Math.abs(cents - computed.vatCents) > LIMITS.creditVatCents) return invalidData(`${at}, ${key}`);
    vatCents[computed.rate] = cents;
  }
  return Object.keys(vatCents).length > 0 ? vatCents : undefined;
}

/** What makes an invoice a credit note; `invoice` is the rest of the document, read already. */
function readCreditOrigin(value: unknown, path: string, invoice: Invoice): CreditOrigin {
  const r = asRecord(value, path);
  const filled = (key: string, text: string) => (text.trim() === '' ? invalidData(`${path}, ${key}`) : text);
  const vatCents = readCreditVat(r, path, invoice);
  return {
    id: matching(r, 'id', path, ID),
    number: filled('number', readString(r, 'number', path, LIMITS.text)),
    issueDate: filled('issueDate', readDate(r, 'issueDate', path)),
    taxableSupplyDate: readDate(r, 'taxableSupplyDate', path),
    reason: filled('reason', readString(r, 'reason', path, LIMITS.text)),
    refund: readBoolean(r, 'refund', path),
    ...(vatCents ? { vatCents } : {}),
  };
}

// A draft may hold a line over the limit, a price VAT was added to over its own one or a discount above its base while
// it is typed; the editor refuses to save it, the draft still loads. Likewise a reverse charge item after the supplier became a non-payer: saving turns it
// into 0 %, and the prices with VAT of such a draft, which count again when the supplier becomes a payer. A draft is
// always an invoice: a credit note is issued at once and never edited.
function readInvoice(value: unknown, path: string, source: InvoiceSource): Invoice {
  const r = asRecord(value, path);
  const items = readArray(r, 'items', path, LIMITS.itemsPerInvoice, `${path} má příliš mnoho položek.`);
  const invoice: Invoice = {
    id: matching(r, 'id', path, ID),
    number: readString(r, 'number', path, LIMITS.text),
    issueDate: readDate(r, 'issueDate', path),
    dueDate: readDate(r, 'dueDate', path),
    taxableSupplyDate: readDate(r, 'taxableSupplyDate', path),
    variableSymbol: matching(r, 'variableSymbol', path, /^\d{0,10}$/),
    supplier: readSnapshot(own(r, 'supplier'), `${path}, dodavatel`),
    appearance: readAppearance(r, path, appearanceMode(source)),
    customer: readParty(own(r, 'customer'), `${path}, odběratel`),
    items: items.map((item, i) => readItem(item, `${path}, položka ${i + 1}`, source)),
    note: readString(r, 'note', path, LIMITS.note),
    paymentMethod: readString(r, 'paymentMethod', path, LIMITS.text),
    showQr: readBoolean(r, 'showQr', path),
    paid: readBoolean(r, 'paid', path),
    paidAt: readNullableDate(r, 'paidAt', path),
    sentAt: readMarkDate(r, 'sentAt', path),
    remindedAt: readMarkDate(r, 'remindedAt', path),
    savedAt: readString(r, 'savedAt', path, LIMITS.text),
  };
  const discount = hasDiscounts(source) ? readDiscount(r, path) : undefined;
  if (discount) invoice.discount = discount;
  const pricesWithVat = readPricesWithVat(r, path, source);
  if (pricesWithVat && (source === 'draft' || invoice.supplier.vatPayer)) invoice.pricesWithVat = true;
  if (source === 'draft') return invoice;
  if (isInvoiceDiscountTooHigh(invoice)) return invalidData(`${path}, sleva`);
  rejectNonPayerReverseCharge(invoice, path);
  const creditOf = own(r, 'creditOf');
  if (creditOf === undefined) return invoice;
  const at = `${path}, dobropis`;
  // No older Invoo writes the key. It is damage, and dropping it would turn a credit note into income.
  if (!since(source, 7)) return invalidData(at);
  const credit: Invoice = { ...invoice, creditOf: readCreditOrigin(creditOf, at, invoice) };
  return invoiceTotals(credit).totalCents < 0 ? credit : invalidData(`${at}, částka`);
}

function readCatalogItem(value: unknown, path: string, version: DataVersion): CatalogItem {
  const r = asRecord(value, path);
  return {
    description: readString(r, 'description', path, LIMITS.text),
    unit: readString(r, 'unit', path, LIMITS.text),
    unitPriceCents: readInteger(r, 'unitPriceCents', path, LIMITS.unitPriceCents),
    vatRate: readVatRate(r, path, version),
    ...(readPricesWithVat(r, path, version) ? { pricesWithVat: true } : {}),
  };
}

function rejectDuplicates(invoices: Invoice[]): void {
  const ids = new Set(invoices.map((i) => i.id));
  const numbers = new Set(invoices.map((i) => i.number));
  if (ids.size !== invoices.length || numbers.size !== invoices.length) {
    throw new Error('Záloha obsahuje dvě faktury se stejným číslem nebo id.');
  }
}

/**
 * A credit note corrects an invoice, never itself or another credit note. Its invoice may be missing: the credit note
 * still prints alone, and refusing it would lose the whole file.
 */
function rejectCreditOfCredit(invoices: Invoice[]): void {
  const credits = new Set(invoices.filter(isCreditNote).map((invoice) => invoice.id));
  invoices.forEach(({ creditOf }, i) => {
    if (creditOf && credits.has(creditOf.id)) invalidData(`faktura ${i + 1}, dobropis, id`);
  });
}

function readLogo(value: unknown, path: string): StoredLogo {
  const r = asRecord(value, path);
  const id = matching(r, 'id', path, LOGO_ID);
  const dataUrl = readString(r, 'dataUrl', path, LIMITS.logoChars);
  return { id, dataUrl: isLogoDataUrl(dataUrl) ? dataUrl : invalidData(`${path}, dataUrl`) };
}

/** Every logo id is unique, and every one the profile or an invoice names is in the file. */
function rejectUnknownLogos(data: AppData): void {
  const ids = new Set(data.logos.map((logo) => logo.id));
  if (ids.size !== data.logos.length) throw new Error('Záloha obsahuje dvě loga se stejným id.');
  const check = (appearance: InvoiceAppearance, path: string) => {
    if (appearance.logoId !== null && !ids.has(appearance.logoId)) invalidData(`${path}, vzhled, logoId`);
  };
  if (data.supplier) check(data.supplier.appearance, 'profil dodavatele');
  data.invoices.forEach((invoice, i) => check(invoice.appearance, `faktura ${i + 1}`));
}

/**
 * A version 3 to 8 object (or a version 2 one, which gets the default look and no logos) rebuilt field by field as
 * version 8: unknown keys are dropped, nothing of the input is kept by reference, and logos nothing uses are left out.
 */
function readAppData(value: unknown, version: DataVersion): AppData {
  const r = asRecord(value, 'záloha');
  const supplier = own(r, 'supplier');
  const invoices = readArray(r, 'invoices', 'záloha', LIMITS.invoices, 'Záloha má příliš mnoho faktur.');
  const customers = readArray(r, 'customers', 'záloha', LIMITS.customers, 'Záloha má příliš mnoho odběratelů.');
  const items = readArray(r, 'items', 'záloha', LIMITS.catalog, 'Záloha má příliš mnoho uložených položek.');
  const logos = version === 2 ? [] : readArray(r, 'logos', 'záloha', LIMITS.logos, 'Záloha má příliš mnoho log.');
  const data: AppData = {
    version: CURRENT_VERSION,
    supplier: supplier === null ? null : readProfile(supplier, appearanceMode(version)),
    invoices: invoices.map((v, i) => readInvoice(v, `faktura ${i + 1}`, version)),
    customers: customers.map((v, i) => readParty(v, `odběratel ${i + 1}`)),
    items: items.map((v, i) => readCatalogItem(v, `uložená položka ${i + 1}`, version)),
    logos: logos.map((v, i) => readLogo(v, `logo ${i + 1}`)),
    lastBackupAt: readNullableDate(r, 'lastBackupAt', 'záloha'),
  };
  rejectDuplicates(data.invoices);
  rejectCreditOfCredit(data.invoices);
  rejectUnknownLogos(data);
  return pruneLogos(data);
}

function parseJson(text: string): unknown {
  if (text.length > LIMITS.fileBytes) throw new Error(FILE_TOO_LARGE);
  try {
    // A byte order mark, as some editors save JSON, is not part of the data.
    return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) as unknown;
  } catch {
    throw new Error('Soubor není platný JSON.');
  }
}

/**
 * Reads stored data or a backup file as version 8: version 8 as is, version 7 without prices with VAT, version 6 also
 * without credit notes, version 5 also without the reverse charge, version 4 also without discounts, version 3 also
 * with no invoice sent or reminded, version 2 also with the default look (Invoo, no accent, no logo, footer on),
 * version 1 migrated (and then checked as version 8). Throws a Czech message for anything else, its own one for a
 * newer version; the caller keeps its current data.
 */
export function parseAppData(text: string): AppData {
  const value = parseJson(text);
  if (!isRecord(value)) throw new Error(NOT_INVOO);
  const version = own(value, 'version');
  const known = DATA_VERSIONS.find((supported) => supported === version);
  if (known !== undefined) return readAppData(value, known);
  if (version === 1) return readAppData(migrateV1(parseAppDataV1(value)), CURRENT_VERSION);
  if (typeof version === 'number' && version > CURRENT_VERSION) throw new Error(NEWER_INVOO);
  throw new Error(NOT_INVOO);
}

/** The stored new-invoice draft (one saved before version 3 gets the default look), or null when it is not valid. */
export function parseDraft(text: string): Invoice | null {
  try {
    return readInvoice(parseJson(text), 'koncept', 'draft');
  } catch {
    return null;
  }
}
