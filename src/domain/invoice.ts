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
  /** Without VAT for a VAT payer, unless the invoice has `pricesWithVat`. */
  unitPriceCents: number;
  vatRate: VatTreatment;
  /** Set by the v1 migration only, where the old float arithmetic gave a different line total. */
  legacyLineCents?: number;
  /** Off the whole line, not the unit price; an amount is with or without VAT as the unit price is. */
  discount?: Discount;
}

/** The invoice a credit note corrects, as it was when the credit note was issued. */
export interface CreditOrigin {
  id: string;
  number: string;
  issueDate: string;
  /** DUZP of the invoice; a non-payer's one may have none. */
  taxableSupplyDate: string;
  reason: string;
  /** The invoice was paid when credited, so the money goes back; otherwise the credit lowers what is owed. */
  refund: boolean;
  /**
   * Positive VAT of a rate, only where it differs from the one computed from the base: the credits of one invoice
   * must add up to its VAT, and rounding each of them alone would not.
   */
  vatCents?: Partial<Record<12 | 21, number>>;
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
  /** Off the sum of the lines after their own discounts; an amount is with or without VAT as the prices are. */
  discount?: Discount;
  /**
   * Prices and discounts in Kč include VAT, which is taken out of them; those under the reverse charge have none.
   * A missing key means without VAT, `false` is never stored. Only hasPricesWithVat says whether it counts.
   */
  pricesWithVat?: true;
  note: string;
  paymentMethod: string;
  showQr: boolean;
  paid: boolean;
  /** The day it was marked paid in Invoo, or the one an import gave; null for a paid invoice when it is not known. */
  paidAt: string | null;
  /** The day it was sent, and the customer reminded; null when not. Only the user's switch or an import sets them. */
  sentAt: string | null;
  remindedAt: string | null;
  savedAt: string;
  /** Makes the document a credit note. Its items and discount are stored positive; only invoiceTotals negates them. */
  creditOf?: CreditOrigin;
}

export function isCreditNote({ creditOf }: Pick<Invoice, 'creditOf'>): boolean {
  return creditOf !== undefined;
}

/** A remembered item: picking it in the editor fills unit, price and VAT rate. */
export interface CatalogItem {
  description: string;
  unit: string;
  unitPriceCents: number;
  vatRate: VatTreatment;
  /** The price includes VAT, as on the invoice it was remembered from. */
  pricesWithVat?: true;
}

export function emptyParty(): Party {
  return { name: '', street: '', city: '', zip: '', ico: '', dic: '' };
}
