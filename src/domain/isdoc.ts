import { formatCzechDate } from './dates';
import type { Invoice, VatTreatment } from './invoice';
import { invoiceSlug } from './invoiceNumber';
import { hasPricesWithVat, invoiceTotals } from './invoiceTotals';
import { isdocLines, type IsdocLine } from './isdocLines';
import { customerParty, supplierParty } from './isdocParty';
import { isdocPayment } from './isdocPayment';
import { roundHalfAway } from './money';
import { taxGroups, type TaxGroup } from './taxGroups';
import { uuidV5 } from './uuid';
import { element, xmlDocument, type XmlElement } from './xml';

// ISDOC 6.0.2, the Czech format of an electronic invoice (https://isdoc.cz). The order of the elements is given by its
// schema, src/test/isdoc/isdoc-invoice-6.0.2.xsd.

// Never change it: every invoice exported again would then look like a new one to the accounting program.
const INVOO_NAMESPACE = '3f9ef390-b606-4c09-9026-1733b837657f';

/** An integer count of 10^-places as a decimal text: (-680n, 2) → "-6.80". */
function decimal(units: bigint, places: number): string {
  const digits = String(units < 0n ? -units : units).padStart(places + 1, '0');
  return `${units < 0n ? '-' : ''}${digits.slice(0, -places)}.${digits.slice(-places)}`;
}

const amount = (name: string, cents: number) => element(name, decimal(BigInt(cents), 2));

const percentOf = (treatment: VatTreatment) => (treatment === 'reverseCharge' ? 0 : treatment);

/** UnitPrice and UnitPriceTaxInclusive; the one that is computed has four decimals. */
function unitPrices({ unitPriceCents, treatment }: IsdocLine, withVat: boolean): XmlElement[] {
  const percentWithVat = BigInt(100 + percentOf(treatment));
  const cents = BigInt(unitPriceCents);
  if (!withVat) {
    // Exact: haléře × percent has four decimals.
    return [amount('UnitPrice', unitPriceCents), element('UnitPriceTaxInclusive', decimal(cents * percentWithVat, 4))];
  }
  return [
    element('UnitPrice', decimal(roundHalfAway(cents * 10_000n, percentWithVat), 4)),
    element('UnitPriceTaxInclusive', decimal(cents * 100n, 4)),
  ];
}

function lineElement(line: IsdocLine, id: number, vatPayer: boolean, withVat: boolean): XmlElement {
  const percent = percentOf(line.treatment);
  const reverseCharge = line.treatment === 'reverseCharge';
  return element('InvoiceLine', [
    element('ID', String(id)),
    element('InvoicedQuantity', line.quantity, line.unit ? { unitCode: line.unit } : {}),
    amount('LineExtensionAmount', line.baseCents),
    line.beforeDiscountCents === undefined
      ? null
      : amount('LineExtensionAmountBeforeDiscount', line.beforeDiscountCents),
    amount('LineExtensionAmountTaxInclusive', line.baseCents + line.vatCents),
    amount('LineExtensionTaxAmount', line.vatCents),
    ...unitPrices(line, withVat),
    element('ClassifiedTaxCategory', [
      element('Percent', String(percent)),
      // 1 is VAT taken out of the price with VAT ("Shora"), 0 is VAT added to the price without it ("Zdola").
      element('VATCalculationMethod', withVat && percent > 0 ? '1' : '0'),
      element('VATApplicable', String(vatPayer)),
      // The code of the supply is required, but may be empty: Invoo does not know it and must not invent one.
      reverseCharge ? element('LocalReverseCharge', [element('LocalReverseChargeCode', '')]) : null,
    ]),
    reverseCharge ? element('Note', 'Daň odvede zákazník') : null,
    element('Item', [element('Description', line.description)]),
  ]);
}

function subtotalElement({ treatment, baseCents, vatCents }: TaxGroup, vatPayer: boolean): XmlElement {
  const totalCents = baseCents + vatCents;
  return element('TaxSubTotal', [
    amount('TaxableAmount', baseCents),
    amount('TaxAmount', vatCents),
    amount('TaxInclusiveAmount', totalCents),
    amount('AlreadyClaimedTaxableAmount', 0),
    amount('AlreadyClaimedTaxAmount', 0),
    amount('AlreadyClaimedTaxInclusiveAmount', 0),
    amount('DifferenceTaxableAmount', baseCents),
    amount('DifferenceTaxAmount', vatCents),
    amount('DifferenceTaxInclusiveAmount', totalCents),
    element('TaxCategory', [
      element('Percent', String(percentOf(treatment))),
      vatPayer ? element('TaxScheme', 'VAT') : null,
      element('VATApplicable', String(vatPayer)),
      element('LocalReverseChargeFlag', String(treatment === 'reverseCharge')),
    ]),
  ]);
}

function paymentElement(invoice: Invoice, totalCents: number): XmlElement | null {
  const { account } = isdocPayment(invoice);
  if (!account) return null;
  return element('PaymentMeans', [
    element('Payment', [
      amount('PaidAmount', totalCents),
      element('PaymentMeansCode', '42'),
      element('Details', [
        element('PaymentDueDate', invoice.dueDate),
        element('ID', account.id),
        element('BankCode', account.bankCode),
        element('Name', ''),
        element('IBAN', account.iban),
        element('BIC', ''),
        invoice.variableSymbol ? element('VariableSymbol', invoice.variableSymbol) : null,
      ]),
    ]),
  ]);
}

/** The stamp of the paper; ISDOC has no element for it. */
function paidNote({ paid, paidAt }: Invoice): string {
  if (!paid) return '';
  return paidAt ? `Zaplaceno ${formatCzechDate(paidAt)}` : 'Zaplaceno';
}

/** The ISDOC file of an invoice isdocProblem has nothing against; its amounts are those of invoiceTotals. */
export function isdocXml(invoice: Invoice, uuid: string): string {
  const { vatPayer } = invoice.supplier;
  const withVat = hasPricesWithVat(invoice);
  const { baseCents, vatCents, totalCents } = invoiceTotals(invoice);
  const note = [invoice.note.trim(), ...isdocPayment(invoice).notes, paidNote(invoice)]
    .filter((text) => text !== '')
    .join('\n');
  return xmlDocument(
    element(
      'Invoice',
      [
        element('DocumentType', '1'),
        element('ID', invoice.number.trim()),
        element('UUID', uuid),
        element('IssuingSystem', 'Invoo (invoo.cz)'),
        element('IssueDate', invoice.issueDate),
        vatPayer ? element('TaxPointDate', invoice.taxableSupplyDate) : null,
        element('VATApplicable', String(vatPayer)),
        element('ElectronicPossibilityAgreementReference', ''),
        note ? element('Note', note) : null,
        element('LocalCurrencyCode', 'CZK'),
        element('CurrRate', '1'),
        element('RefCurrRate', '1'),
        element('AccountingSupplierParty', [supplierParty(invoice.supplier)]),
        element('AccountingCustomerParty', [customerParty(invoice.customer)]),
        element(
          'InvoiceLines',
          isdocLines(invoice).map((line, i) => lineElement(line, i + 1, vatPayer, withVat)),
        ),
        element('TaxTotal', [
          ...taxGroups(invoice).map((group) => subtotalElement(group, vatPayer)),
          amount('TaxAmount', vatCents),
        ]),
        element('LegalMonetaryTotal', [
          amount('TaxExclusiveAmount', baseCents),
          amount('TaxInclusiveAmount', totalCents),
          amount('AlreadyClaimedTaxExclusiveAmount', 0),
          amount('AlreadyClaimedTaxInclusiveAmount', 0),
          amount('DifferenceTaxExclusiveAmount', baseCents),
          amount('DifferenceTaxInclusiveAmount', totalCents),
          amount('PayableRoundingAmount', 0),
          amount('PaidDepositsAmount', 0),
          amount('PayableAmount', totalCents),
        ]),
        paymentElement(invoice, totalCents),
      ],
      { xmlns: 'http://isdoc.cz/namespace/2013', version: '6.0.2' },
    ),
  );
}

/**
 * The same for every export of one invoice, so an accounting program sees a correction and not a second invoice. The
 * id is unique in one browser only, hence the supplier; a changed number makes another document.
 */
export function isdocUuid({ supplier, id, number }: Invoice): Promise<string> {
  return uuidV5(INVOO_NAMESPACE, JSON.stringify([supplier.party.ico.replace(/\s/g, ''), id, number.trim()]));
}

/** "2026/09 001" → "faktura-2026-09-001.isdoc". */
export function isdocFileName(invoiceNumber: string): string {
  const slug = invoiceSlug(invoiceNumber);
  return slug === 'faktura' ? 'faktura.isdoc' : `faktura-${slug}.isdoc`;
}
