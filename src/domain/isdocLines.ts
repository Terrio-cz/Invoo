import { splitDiscount } from './discount';
import { formatDiscount } from './discountInput';
import type { Invoice, VatTreatment } from './invoice';
import { filledItems, itemTotalCents, lineBeforeDiscountCents } from './invoiceTotals';
import { taxGroups, type TaxGroup } from './taxGroups';

export interface IsdocLine {
  description: string;
  quantity: string;
  unit: string;
  unitPriceCents: number;
  treatment: VatTreatment;
  baseCents: number;
  /** Only for an item with a discount of its own. */
  beforeDiscountCents?: number;
  vatCents: number;
}

type LineBase = Omit<IsdocLine, 'vatCents'>;

function printedLines({ items, supplier }: Invoice): LineBase[] {
  return filledItems(items).map((item) => ({
    description: item.description.trim(),
    quantity: item.quantity,
    unit: item.unit.trim(),
    unitPriceCents: item.unitPriceCents,
    treatment: supplier.vatPayer ? item.vatRate : 0,
    baseCents: itemTotalCents(item),
    ...(item.discount ? { beforeDiscountCents: lineBeforeDiscountCents(item) } : {}),
  }));
}

/** ISDOC has no discount of a whole invoice, so each group gets its share as a line; the printed lines stay as they are. */
function discountLines({ discount }: Invoice, printed: LineBase[], groups: TaxGroup[]): LineBase[] {
  if (!discount) return [];
  const label = 'Sleva z celé faktury';
  const description = discount.kind === 'percent' ? `${label} ${formatDiscount(discount)}` : label;
  return groups.flatMap(({ treatment, baseCents }) => {
    const lines = printed.filter((line) => line.treatment === treatment);
    const cents = lines.reduce((rest, line) => rest - line.baseCents, baseCents);
    if (cents === 0) return [];
    return [{ description, quantity: '1', unit: '', unitPriceCents: cents, treatment, baseCents: cents }];
  });
}

/** VAT is a percentage of the group like a percentage discount, so the same split makes the lines add up to it. */
function splitVat(treatment: VatTreatment, bases: number[]): number[] {
  const rate = treatment === 'reverseCharge' ? 0 : treatment;
  return splitDiscount(bases, { kind: 'percent', basisPoints: rate * 100 });
}

/** The printed lines, then the shares of the invoice discount; per group they add up to the bases and VAT of taxGroups. */
export function isdocLines(invoice: Invoice): IsdocLine[] {
  const groups = taxGroups(invoice);
  const printed = printedLines(invoice);
  const lines = [...printed, ...discountLines(invoice, printed, groups)];
  const vat = new Map<LineBase, number>();
  for (const { treatment } of groups) {
    const members = lines.filter((line) => line.treatment === treatment);
    const shares = splitVat(
      treatment,
      members.map((line) => line.baseCents),
    );
    members.forEach((line, i) => vat.set(line, shares[i] ?? 0));
  }
  return lines.map((line) => ({ ...line, vatCents: vat.get(line) ?? 0 }));
}
