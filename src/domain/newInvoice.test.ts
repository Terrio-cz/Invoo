import { describe, expect, it } from 'vitest';
import { emptyAppData } from '../storage/appData';
import { parseAppData } from '../storage/appDataSchema';
import { fixtureDiscounted, fixtureInvoice, fixtureProfile, fixtureReverseCharge } from '../test/invoiceFixture';
import { defaultAppearance, type InvoiceAppearance } from './invoiceAppearance';
import { createBlankInvoice, duplicateInvoice } from './newInvoice';
import { saveInvoice } from './records';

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

  it('gives a supplier who is a non-payer now a copy that saves without the reverse charge and loads back', () => {
    const source = fixtureReverseCharge();
    const data = { ...emptyAppData(), supplier: fixtureProfile({ vatPayer: false }), invoices: [source] };
    const copy = duplicateInvoice(source, data, '2026-10-01', newId);
    const loaded = parseAppData(JSON.stringify(saveInvoice(data, copy, 'a', true)));
    const saved = loaded.invoices.find((invoice) => invoice.number === copy.number);
    expect(saved?.items.map((item) => item.vatRate)).toEqual([21, 12, 0, 0]);
  });

  it('gives a copy of an invoice without discounts no discount key', () => {
    const source = fixtureInvoice();
    const copy = duplicateInvoice(source, { invoices: [source], supplier: null }, '2026-10-01', newId);
    expect(copy).not.toHaveProperty('discount');
    expect(copy.items[0]).not.toHaveProperty('discount');
  });
});
