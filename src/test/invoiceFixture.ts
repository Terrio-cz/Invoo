import type { ImportedInvoice } from '../domain/importedRecords';
import type { CreditOrigin, Invoice, InvoiceItem, VatTreatment } from '../domain/invoice';
import { defaultAppearance } from '../domain/invoiceAppearance';
import type { SupplierProfile } from '../domain/supplierProfile';

// Invented companies and numbers only. 00001121 passes the IČO check; both accounts pass mod 11.

/** A 1×1 transparent PNG, the smallest valid logo. */
export const FIXTURE_LOGO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/** A distinct valid PNG data URL per n: the 1×1 PNG with a different filler block after its header. */
export function fixtureLogo(n: number): string {
  const block = n.toString(36).padStart(4, 'A').slice(-4);
  return `${FIXTURE_LOGO.slice(0, -4)}${block}${FIXTURE_LOGO.slice(-4)}`;
}

export function fixtureItem(
  description: string,
  quantity: string,
  unitPriceCents: number,
  vatRate: VatTreatment = 0,
  id = `i-${description.normalize('NFD').replace(/[^A-Za-z0-9]/g, '') || 'row'}`,
): InvoiceItem {
  return { id, description, quantity, unit: 'ks', unitPriceCents, vatRate };
}

export function fixtureProfile(overrides: Partial<SupplierProfile> = {}): SupplierProfile {
  return {
    party: { name: 'Ukázka s.r.o.', street: 'Vymyšlená 1', city: 'Praha', zip: '110 00', ico: '00001121', dic: '' },
    vatPayer: false,
    email: '',
    registryNote: 'Zapsáno v obchodním rejstříku (smyšlený záznam).',
    accountPrefix: '19',
    accountNumber: '2000145399',
    bankCode: '0800',
    appearance: defaultAppearance(),
    ...overrides,
  };
}

export function fixtureInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: '2026-09-001',
    number: '2026-09-001',
    issueDate: '2026-09-02',
    dueDate: '2026-09-16',
    taxableSupplyDate: '2026-09-02',
    variableSymbol: '202609001',
    supplier: {
      party: { name: 'Ukázka s.r.o.', street: 'Vymyšlená 1', city: 'Praha', zip: '110 00', ico: '00001121', dic: '' },
      vatPayer: false,
      email: '',
      registryNote: '',
      bankAccount: '19-2000145399/0800',
    },
    appearance: defaultAppearance(),
    customer: { name: 'Odběratel Test a.s.', street: 'Testovací 5', city: 'Brno', zip: '602 00', ico: '', dic: '' },
    items: [fixtureItem('Vývoj', '10', 80_000)],
    note: '',
    paymentMethod: 'Převodem',
    showQr: true,
    paid: false,
    paidAt: null,
    sentAt: null,
    remindedAt: null,
    savedAt: '',
    ...overrides,
  };
}

/** A credit note of `original` issued on 5. 1. 2027, for all of it unless `overrides` has other items. */
export function fixtureCredit(
  original: Invoice,
  overrides: Partial<Invoice> = {},
  origin: Partial<CreditOrigin> = {},
): Invoice {
  const { id, number, issueDate, taxableSupplyDate, paid } = original;
  return {
    ...original,
    id: 'd2027-001',
    number: 'D2027-001',
    issueDate: '2027-01-05',
    dueDate: '',
    taxableSupplyDate: '2027-01-05',
    note: '',
    paymentMethod: '',
    showQr: false,
    paid: false,
    paidAt: null,
    sentAt: null,
    remindedAt: null,
    creditOf: { id, number, issueDate, taxableSupplyDate, reason: 'Zrušení faktury', refund: paid, ...origin },
    ...overrides,
  };
}

/** fixtureInvoice as an import hands it over: without an id and the time it was saved. */
export function fixtureImported(overrides: Partial<ImportedInvoice> = {}): ImportedInvoice {
  const invoice: Partial<Invoice> = fixtureInvoice(overrides);
  delete invoice.id;
  delete invoice.savedAt;
  return invoice as ImportedInvoice;
}

/**
 * A VAT payer's invoice with every kind of discount, worked by hand: 8 000,00 at 21 % less 15 % is 6 800,00;
 * 300,50 at 12 % less 50,50 is 250,00; 10 % off both leaves 6 120,00 and 225,00, with VAT 1 285,20 and 27,00.
 * To pay: 7 657,20.
 */
export function fixtureDiscounted(overrides: Partial<Invoice> = {}): Invoice {
  const { supplier } = fixtureInvoice();
  return fixtureInvoice({
    supplier: { ...supplier, vatPayer: true, party: { ...supplier.party, dic: 'CZ00001121' } },
    items: [
      { ...fixtureItem('Vývoj', '10', 80_000, 21), discount: { kind: 'percent', basisPoints: 1_500 } },
      { ...fixtureItem('Kniha', '2', 15_025, 12), discount: { kind: 'amount', cents: 5_050 } },
    ],
    discount: { kind: 'percent', basisPoints: 1_000 },
    ...overrides,
  });
}

/** A VAT payer's invoice for 100,00 including 21 % VAT, which is 17,36 (17,355) and leaves a base of 82,64. */
export function fixtureWithVat(overrides: Partial<Invoice> = {}): Invoice {
  const { supplier } = fixtureDiscounted();
  return fixtureInvoice({
    supplier,
    items: [fixtureItem('Kniha', '1', 10_000, 21)],
    pricesWithVat: true,
    ...overrides,
  });
}

/**
 * fixtureDiscounted with two more lines, worked by hand: 100,00 at 0 %, and 2 000,00 under the reverse charge less
 * 10 %, which is 1 800,00. 10 % off the invoice leaves bases of 6 120,00 / 225,00 / 90,00 and 1 620,00 under the
 * reverse charge, 8 055,00 together, with VAT 1 285,20 and 27,00. To pay: 9 367,20.
 */
export function fixtureReverseCharge(overrides: Partial<Invoice> = {}): Invoice {
  const discounted = fixtureDiscounted();
  return {
    ...discounted,
    customer: { ...discounted.customer, dic: 'CZ90000005' },
    items: [
      ...discounted.items,
      fixtureItem('Kurz', '1', 10_000, 0),
      {
        ...fixtureItem('Montáž', '4', 50_000, 'reverseCharge'),
        discount: { kind: 'percent', basisPoints: 1_000 },
      },
    ],
    ...overrides,
  };
}
