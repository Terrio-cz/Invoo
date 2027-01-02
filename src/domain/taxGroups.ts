import type { Invoice, VatTreatment } from './invoice';
import { invoiceTotals } from './invoiceTotals';

/** One VAT rate or the reverse charge of a VAT payer's invoice; a non-payer's invoice is a single group at 0 %. */
export interface TaxGroup {
  treatment: VatTreatment;
  baseCents: number;
  vatCents: number;
}

/** The sum of the group as the invoice states its prices: with VAT when they include it. */
export function enteredCents({ baseCents, vatCents }: TaxGroup, withVat: boolean): number {
  return withVat ? baseCents + vatCents : baseCents;
}

/** The groups of invoiceTotals in the order the invoice prints them. */
export function taxGroups(invoice: Invoice): TaxGroup[] {
  const { baseCents, rates, reverseChargeCents } = invoiceTotals(invoice);
  if (!invoice.supplier.vatPayer) return [{ treatment: 0, baseCents, vatCents: 0 }];
  const groups: TaxGroup[] = rates.map((total) => ({
    treatment: total.rate,
    baseCents: total.baseCents,
    vatCents: total.vatCents,
  }));
  if (reverseChargeCents !== undefined) {
    groups.push({ treatment: 'reverseCharge', baseCents: reverseChargeCents, vatCents: 0 });
  }
  return groups;
}
