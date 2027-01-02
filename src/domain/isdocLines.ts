import { splitInProportion } from './discount';
import { formatDiscount } from './discountInput';
import type { Invoice, VatTreatment } from './invoice';
import { filledItems, hasPricesWithVat, itemTotalCents, lineBeforeDiscountCents } from './invoiceTotals';
import { enteredCents, taxGroups } from './taxGroups';
import { priceWithoutVatCents } from './vatPrice';

export interface IsdocLine {
  description: string;
  quantity: string;
  unit: string;
  /** As the invoice states its prices. */
  unitPriceCents: number;
  treatment: VatTreatment;
  baseCents: number;
  /** Without VAT; only for an item with a discount of its own. */
  beforeDiscountCents?: number;
  vatCents: number;
}

/** A line with its amounts as the invoice states its prices. */
interface EnteredLine extends Omit<IsdocLine, 'baseCents' | 'vatCents'> {
  cents: number;
}

function printedLines({ items, supplier }: Invoice): EnteredLine[] {
  return filledItems(items).map((item) => ({
    description: item.description.trim(),
    quantity: item.quantity,
    unit: item.unit.trim(),
    unitPriceCents: item.unitPriceCents,
    treatment: supplier.vatPayer ? item.vatRate : 0,
    cents: itemTotalCents(item),
    ...(item.discount ? { beforeDiscountCents: lineBeforeDiscountCents(item) } : {}),
  }));
}

/** ISDOC has no discount of a whole invoice, so each group gets its share as a line; the printed lines stay as they are. */
function discountLines(invoice: Invoice, printed: EnteredLine[]): EnteredLine[] {
  const { discount } = invoice;
  if (!discount) return [];
  const withVat = hasPricesWithVat(invoice);
  const label = 'Sleva z celé faktury';
  const description = discount.kind === 'percent' ? `${label} ${formatDiscount(discount)}` : label;
  return taxGroups(invoice).flatMap((group) => {
    const { treatment } = group;
    const lines = printed.filter((line) => line.treatment === treatment);
    const cents = lines.reduce((rest, line) => rest - line.cents, enteredCents(group, withVat));
    if (cents === 0) return [];
    return [{ description, quantity: '1', unit: '', unitPriceCents: cents, treatment, cents }];
  });
}

/** The printed lines, then the shares of the invoice discount; per group they add up to the bases and VAT of taxGroups. */
export function isdocLines(invoice: Invoice): IsdocLine[] {
  const withVat = hasPricesWithVat(invoice);
  const printed = printedLines(invoice);
  const lines = [...printed, ...discountLines(invoice, printed)];
  const vat = new Map<EnteredLine, number>();
  for (const { treatment, vatCents } of taxGroups(invoice)) {
    const members = lines.filter((line) => line.treatment === treatment);
    const rate = treatment === 'reverseCharge' ? 0 : treatment;
    const shares = splitInProportion(
      members.map((line) => line.cents),
      BigInt(rate),
      BigInt(withVat ? 100 + rate : 100),
      vatCents,
    );
    members.forEach((line, i) => vat.set(line, shares[i] ?? 0));
  }
  return lines.map((entered) => {
    const { cents, beforeDiscountCents, ...line } = entered;
    const vatCents = vat.get(entered) ?? 0;
    return {
      ...line,
      baseCents: withVat ? cents - vatCents : cents,
      ...(beforeDiscountCents === undefined
        ? {}
        : {
            beforeDiscountCents: withVat
              ? priceWithoutVatCents(beforeDiscountCents, line.treatment)
              : beforeDiscountCents,
          }),
      vatCents,
    };
  });
}
