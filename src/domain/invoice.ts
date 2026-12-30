import type { Discount } from './discount';
import type { InvoiceAppearance } from './invoiceAppearance';

export type VatRate = 0 | 12 | 21;

/** Listed highest first, as the invoice prints them. */
export const VAT_RATES: readonly VatRate[] = [21, 12, 0];

/** A VAT rate, or the domestic reverse charge ("PDP"), which has none: the customer declares the tax. */
export type VatTreatment = VatRate | 'reverseCharge';

/** In the order the invoice prints them. */
export const VAT_TREATMENTS: readonly VatTreatment[] = [...VAT_RATES, 'reverseCharge'];

export interface Party {
  name: string;
  street: string;
  city: string;
  zip: string;
  ico: string;
  dic: string;
}

/** The supplier as it was when the invoice was saved; later profile changes never alter an issued invoice. */
export interface SupplierSnapshot {
  party: Party;
  vatPayer: boolean;
  email: string;
  registryNote: string;
  /** "19-2000145399/0800", or the text a migrated invoice carried. */
  bankAccount: string;
}

export interface InvoiceItem {
  id: string;
  description: string;
  /** Canonical decimal ("1.5"), at most 6 decimals. */
  quantity: string;
  unit: string;
  /** Without VAT for a VAT payer. */
  unitPriceCents: number;
  vatRate: VatTreatment;
  /** Set by the v1 migration only, where the old float arithmetic gave a different line total. */
  legacyLineCents?: number;
  /** Off the whole line, not the unit price; an amount is without VAT for a VAT payer. */
  discount?: Discount;
}

export interface Invoice {
  id: string;
  number: string;
  /** ISO dates (YYYY-MM-DD). */
  issueDate: string;
  dueDate: string;
  /** DUZP; equals the issue date unless changed. */
  taxableSupplyDate: string;
  /** Digits only, at most 10. */
  variableSymbol: string;
  supplier: SupplierSnapshot;
  /** The look it was saved with; like the supplier, a later change of the default never alters it. */
  appearance: InvoiceAppearance;
  customer: Party;
  items: InvoiceItem[];
  /** Off the sum of the lines after their own discounts; an amount is without VAT for a VAT payer. */
  discount?: Discount;
  note: string;
  paymentMethod: string;
  showQr: boolean;
  paid: boolean;
  /** Known only when marked paid in Invoo; invoices migrated as paid carry null. */
  paidAt: string | null;
  /** The day the user marked it as sent, and as reminded; null when not. Nothing but the user's switch sets them. */
  sentAt: string | null;
  remindedAt: string | null;
  savedAt: string;
}

/** A remembered item: picking it in the editor fills unit, price and VAT rate. */
export interface CatalogItem {
  description: string;
  unit: string;
  unitPriceCents: number;
  vatRate: VatTreatment;
}

export function emptyParty(): Party {
  return { name: '', street: '', city: '', zip: '', ico: '', dic: '' };
}
