import { describe, expect, it } from 'vitest';
import { emptyAppData } from '../storage/appData';
import { parseAppData } from '../storage/appDataSchema';
import {
  fixtureDiscounted,
  fixtureInvoice,
  fixtureItem,
  fixtureProfile,
  fixtureReverseCharge,
  fixtureWithVat,
} from '../test/invoiceFixture';
import type { Invoice, InvoiceItem, VatTreatment } from './invoice';
import { defaultAppearance, type InvoiceAppearance } from './invoiceAppearance';
import { invoiceTotals } from './invoiceTotals';
import { adoptSupplier, createBlankInvoice, duplicateInvoice } from './newInvoice';
import { saveInvoice } from './records';
import { asksToCheckZero } from './uncheckedZero';

let row = 0;
const newId = () => `r${++row}`;
const look: InvoiceAppearance = { template: 'minimal', accent: '#1d4ed8', logoId: 'logo-3', brandFooter: false };

describe('createBlankInvoice', () => {
  it('takes the look of the profile as a copy', () => {
    const supplier = fixtureProfile({ appearance: { ...look } });
    const blank = createBlankInvoice({ invoices: [], supplier }, '2026-09-02', newId);
    expect(blank.appearance).toEqual(look);
    supplier.appearance.template = 'klasik';
    expect(blank.appearance.template).toBe('minimal');
  });

  it('uses the default look without a profile', () => {
    expect(createBlankInvoice({ invoices: [], supplier: null }, '2026-09-02', newId).appearance).toEqual(
      defaultAppearance(),
    );
  });

  it('starts with prices without VAT, whatever the last invoice had', () => {
    const book = { invoices: [fixtureWithVat()], supplier: fixtureProfile({ vatPayer: true }) };
    expect(createBlankInvoice(book, '2026-10-01', newId)).not.toHaveProperty('pricesWithVat');
  });
});

describe('duplicateInvoice', () => {
  it('keeps the template of the source and takes accent, logo and footer from the profile', () => {
    const source = fixtureInvoice({
      appearance: { template: 'klasik', accent: '#ff0000', logoId: 'logo-1', brandFooter: true },
    });
    const copy = duplicateInvoice(
      source,
      { invoices: [source], supplier: fixtureProfile({ appearance: look }) },
      '2026-10-01',
      newId,
    );
    expect(copy.appearance).toEqual({ template: 'klasik', accent: '#1d4ed8', logoId: 'logo-3', brandFooter: false });
    expect(source.appearance.template).toBe('klasik');
  });

  it('copies the item and invoice discounts, detached from the source', () => {
    const source = fixtureDiscounted();
    const copy = duplicateInvoice(source, { invoices: [source], supplier: null }, '2026-10-01', newId);
    expect(copy.discount).toEqual({ kind: 'percent', basisPoints: 1_000 });
    expect(copy.items.map((item) => item.discount)).toEqual([
      { kind: 'percent', basisPoints: 1_500 },
      { kind: 'amount', cents: 5_050 },
    ]);
    Object.assign(copy.discount!, { basisPoints: 1 });
    Object.assign(copy.items[1]!.discount!, { cents: 1 });
    expect(source).toEqual(fixtureDiscounted());
  });

  it("keeps the reverse charge and the customer's DIČ", () => {
    const source = fixtureReverseCharge();
    const copy = duplicateInvoice(source, { invoices: [source], supplier: null }, '2026-10-01', newId);
    expect(copy.items.map((item) => item.vatRate)).toEqual([21, 12, 0, 'reverseCharge']);
    expect(copy.customer.dic).toBe('CZ90000005');
  });

  it("raises a non-payer's 0 % to 21 % once the supplier pays VAT", () => {
    const source = fixtureInvoice({ items: [fixtureItem('Vývoj', '10', 10_000)] });
    const data = { invoices: [source], supplier: fixtureProfile({ vatPayer: true }) };
    const copy = duplicateInvoice(source, data, '2026-10-01', newId);
    expect(invoiceTotals(source).totalCents).toBe(100_000);
    expect(invoiceTotals(copy).totalCents).toBe(121_000);
  });

  it.each<[string, boolean, string, VatTreatment]>([
    ["keeps the id that asks about a payer's migrated 0 %", true, '1', 0],
    ["gives a non-payer's migrated row raised to 21 % a new id", false, 'new', 21],
  ])('%s', (_case, sourcePays, id, vatRate) => {
    const source = fixtureInvoice({
      supplier: { ...fixtureInvoice().supplier, vatPayer: sourcePays },
      items: [{ ...fixtureItem('Vývoj', '1', 100), id: '1' }],
    });
    const data = { invoices: [source], supplier: fixtureProfile({ vatPayer: true }) };
    const copy = duplicateInvoice(source, data, '2026-10-01', () => 'new');
    expect(copy.items[0]).toMatchObject({ id, vatRate });
  });

  it('keeps the rates a payer chose, 0 % and the reverse charge included', () => {
    const source = fixtureReverseCharge();
    const data = { invoices: [source], supplier: fixtureProfile({ vatPayer: true }) };
    const copy = duplicateInvoice(source, data, '2026-10-01', newId);
    expect(copy.items.map((item) => item.vatRate)).toEqual([21, 12, 0, 'reverseCharge']);
  });

  it("raises only the 0 % rows of a non-payer's invoice", () => {
    const source = fixtureInvoice({
      items: [fixtureItem('A', '1', 100, 21), fixtureItem('B', '1', 100, 12), fixtureItem('C', '1', 100, 0)],
    });
    const data = { invoices: [source], supplier: fixtureProfile({ vatPayer: true }) };
    const copy = duplicateInvoice(source, data, '2026-10-01', newId);
    expect(copy.items.map((item) => item.vatRate)).toEqual([21, 12, 21]);
  });

  it('gives a supplier who is a non-payer now a copy that saves without the reverse charge and loads back', () => {
    const source = fixtureReverseCharge();
    const data = { ...emptyAppData(), supplier: fixtureProfile({ vatPayer: false }), invoices: [source] };
    const copy = duplicateInvoice(source, data, '2026-10-01', newId);
    const loaded = parseAppData(JSON.stringify(saveInvoice(data, copy, 'a', true)));
    const saved = loaded.invoices.find((invoice) => invoice.number === copy.number);
    expect(saved?.items.map((item) => item.vatRate)).toEqual([21, 12, 0, 0]);
  });

  it('keeps prices with VAT, so the copy has the same total', () => {
    const source = fixtureWithVat();
    const copy = duplicateInvoice(source, { invoices: [source], supplier: null }, '2026-10-01', newId);
    expect(invoiceTotals(copy)).toMatchObject({ baseCents: 8_264, vatCents: 1_736, totalCents: 10_000 });
  });

  it('gives a copy of an invoice without discounts no discount key', () => {
    const source = fixtureInvoice();
    const copy = duplicateInvoice(source, { invoices: [source], supplier: null }, '2026-10-01', newId);
    expect(copy).not.toHaveProperty('discount');
    expect(copy.items[0]).not.toHaveProperty('discount');
  });
});

describe('duplicateInvoice of an imported invoice', () => {
  /** The import's own summary and rounding, as it stores them for a payer's rounded invoice without a QR. */
  function importedInvoice() {
    const source = fixtureInvoice({
      showQr: false,
      items: [
        fixtureItem('Vývoj webu', '1', 100_040, 21, 'souhrn'),
        fixtureItem('Zaokrouhlení', '1', -48, 0, 'zaokrouhleni'),
      ],
    });
    return { ...source, supplier: { ...source.supplier, vatPayer: true } };
  }
  const copyOf = (source: Invoice) =>
    duplicateInvoice(source, { invoices: [source], supplier: null }, '2026-10-01', newId);

  it('leaves out the rounding of the original total', () => {
    expect(copyOf(importedInvoice()).items.map((item) => item.description)).toEqual(['Vývoj webu']);
  });

  it('offers the QR payment like any new invoice', () => {
    expect(copyOf(importedInvoice()).showQr).toBe(true);
  });

  it('keeps a rounding line the user typed', () => {
    const source = importedInvoice();
    source.items.push(fixtureItem('Zaokrouhlení', '1', 27, 0, 'a1b2c3d4'));
    expect(copyOf(source).items.map((item) => item.unitPriceCents)).toEqual([100_040, 27]);
  });

  it.each<[string, number]>([
    ['a crown up', 100],
    ['a crown down', -100],
  ])('leaves out a rounding of %s', (_, cents) => {
    const source = importedInvoice();
    source.items[1] = fixtureItem('Zaokrouhlení', '1', cents, 0, 'zaokrouhleni');
    expect(copyOf(source).items.map((item) => item.description)).toEqual(['Vývoj webu']);
  });

  it.each<[string, InvoiceItem]>([
    ['another text and price', fixtureItem('Doprava', '1', 50_000, 21, 'zaokrouhleni')],
    ['another text', fixtureItem('Doprava', '1', -48, 0, 'zaokrouhleni')],
    ['a VAT rate', fixtureItem('Zaokrouhlení', '1', -48, 21, 'zaokrouhleni')],
    ['another quantity', fixtureItem('Zaokrouhlení', '2', -48, 0, 'zaokrouhleni')],
    ['more than a crown', fixtureItem('Zaokrouhlení', '1', 101, 0, 'zaokrouhleni')],
    ['more than a crown off', fixtureItem('Zaokrouhlení', '1', -101, 0, 'zaokrouhleni')],
    [
      'a discount',
      { ...fixtureItem('Zaokrouhlení', '1', 48, 0, 'zaokrouhleni'), discount: { kind: 'amount', cents: 10 } },
    ],
  ])('keeps the line the user rewrote the rounding into, with %s', (_, rewritten) => {
    const source = importedInvoice();
    source.items[1] = rewritten;
    expect({ ...copyOf(source).items[1], id: 'zaokrouhleni' }).toEqual(rewritten);
  });

  it('keeps the rounding when the invoice has no other line', () => {
    const source = importedInvoice();
    source.items = [fixtureItem('Zaokrouhlení', '1', -48, 0, 'zaokrouhleni')];
    expect(copyOf(source).items.map((item) => item.unitPriceCents)).toEqual([-48]);
  });

  it.each<[string, string, boolean, boolean]>([
    ['offers the QR payment when no method is written', '', false, true],
    ['offers the QR payment for a transfer in other words', 'Bankovní převod', false, true],
    ['keeps the QR payment off for cash', 'Hotově', false, false],
    ['keeps the QR payment off for a card', 'Kartou', false, false],
    ['keeps the QR payment the user turned on for cash', 'Hotově', true, true],
  ])('%s', (_, paymentMethod, showQr, expected) => {
    expect(copyOf({ ...importedInvoice(), paymentMethod, showQr }).showQr).toBe(expected);
  });

  it('asks nothing about an imported 0 %, which the document states', () => {
    const source = importedInvoice();
    source.items = [fixtureItem('Kurz', '1', 50_000, 0, 'souhrn')];
    expect([asksToCheckZero(source), asksToCheckZero(copyOf(source))]).toEqual([false, false]);
  });

  it('keeps the QR payment off in a copy of an invoice made in Invoo', () => {
    expect(copyOf(fixtureInvoice({ showQr: false })).showQr).toBe(false);
  });
});

describe('adoptSupplier', () => {
  const draft = (vatPayer: boolean, vatRate: 0 | 'reverseCharge') =>
    fixtureInvoice({
      supplier: { ...fixtureInvoice().supplier, vatPayer },
      items: [fixtureItem('Vývoj', '1', 100, vatRate)],
    });
  const supplier = (vatPayer: boolean) => ({ ...fixtureInvoice().supplier, vatPayer });

  it.each<[string, boolean, 0 | 'reverseCharge', boolean, VatTreatment]>([
    ['raises 0 % when a non-payer becomes a payer', false, 0, true, 21],
    ['keeps the reverse charge when a payer stops paying VAT', true, 'reverseCharge', false, 'reverseCharge'],
  ])('%s', (_case, was, rate, is, expected) => {
    const adopted = adoptSupplier(draft(was, rate), supplier(is));
    expect(adopted.supplier.vatPayer).toBe(is);
    expect(adopted.items[0]?.vatRate).toBe(expected);
  });

  it('remembers prices with VAT while the supplier is a non-payer, whose total is what was typed', () => {
    const nonPayer = adoptSupplier(fixtureWithVat(), supplier(false));
    expect(invoiceTotals(nonPayer)).toMatchObject({ vatCents: 0, totalCents: 10_000 });
    const back = adoptSupplier(nonPayer, supplier(true));
    expect(invoiceTotals(back)).toMatchObject({ vatCents: 1_736, totalCents: 10_000 });
  });

  it("returns a payer's draft with a chosen 0 % as it is while the supplier stays a payer", () => {
    const chosen = draft(true, 0);
    expect(adoptSupplier(chosen, supplier(true))).toBe(chosen);
  });
});
