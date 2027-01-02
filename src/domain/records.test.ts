import { describe, expect, it } from 'vitest';
import { emptyAppData, type AppData } from '../storage/appData';
import {
  fixtureInvoice,
  fixtureItem as item,
  fixtureProfile,
  fixtureReverseCharge,
  fixtureCredit,
  fixtureWithVat,
} from '../test/invoiceFixture';
import { mergeCustomers } from './importedRecords';
import type { Invoice, Party } from './invoice';
import { invoiceTotals } from './invoiceTotals';
import { createBlankInvoice } from './newInvoice';
import { parseAppData } from '../storage/appDataSchema';
import { LIMITS } from './limits';
import {
  catalogPriceCents,
  correctMarkDate,
  deleteCatalogItem,
  deleteCustomer,
  deleteInvoice,
  ID_TAKEN,
  saveInvoice,
  saveProblem,
  setPaid,
  setSent,
  zeroRateOrigin,
} from './records';

const invoice = (number: string, customer = 'Odběratel Test a.s.', ico = '00001121') =>
  fixtureInvoice({
    id: number,
    number,
    customer: { name: customer, street: 'Testovací 5', city: 'Brno', zip: '602 00', ico, dic: '' },
    items: [item('Vývoj', '10', 80_000), item('', '1', 0)],
  });

describe('a saved item', () => {
  const normal = fixtureWithVat();
  delete normal.pricesWithVat;
  const nonPayer = fixtureInvoice();
  const savedFrom = (source: Invoice) => saveInvoice(emptyAppData(), source, 'a').items[0]!;

  it.each<[string, Invoice, Invoice, number]>([
    ['loses its VAT in an invoice with prices without it', fixtureWithVat(), normal, 8_264],
    ['gets VAT in an invoice with prices including it', normal, fixtureWithVat(), 12_100],
    ['stays as it was in an invoice of the same kind', fixtureWithVat(), fixtureWithVat(), 10_000],
    ["keeps its price in a non-payer's invoice", fixtureWithVat(), nonPayer, 10_000],
    [
      'keeps its price under the reverse charge',
      fixtureWithVat({ items: [item('Montáž', '1', 10_000, 'reverseCharge')] }),
      normal,
      10_000,
    ],
  ])('%s', (_, source, target, expected) => {
    expect(catalogPriceCents(savedFrom(source), target)).toBe(expected);
  });

  /** `source` saved with its one item priced as the saved item offers it. */
  const saveOffered = (data: AppData, number: string, source: Invoice) => {
    const entry = data.items[0]!;
    const row = { ...source.items[0]!, unitPriceCents: catalogPriceCents(entry, source) };
    return saveInvoice(data, { ...source, id: number, number, items: [row] }, number);
  };

  it('keeps the agreed price through an invoice of the other kind', () => {
    const first = saveInvoice(emptyAppData(), fixtureWithVat(), 'a');
    const second = saveOffered(first, '2026-09-002', normal);
    expect(second.invoices.find(({ number }) => number === '2026-09-002')?.items[0]?.unitPriceCents).toBe(8_264);
    // 82,64 + 21 % would come back as 99,99.
    expect(catalogPriceCents(second.items[0]!, fixtureWithVat())).toBe(10_000);
    const third = saveOffered(second, '2026-09-003', fixtureWithVat());
    expect(invoiceTotals(third.invoices.find(({ number }) => number === '2026-09-003')!).totalCents).toBe(10_000);
  });

  it('takes a new price over together with its kind', () => {
    const first = saveInvoice(emptyAppData(), fixtureWithVat(), 'a');
    const dearer = { ...normal, id: 'b', number: 'b', items: [item('Kniha', '1', 9_000, 21)] };
    expect(saveInvoice(first, dearer, 'b').items).toEqual([
      { description: 'Kniha', unit: 'ks', unitPriceCents: 9_000, vatRate: 21 },
    ]);
  });
});

describe('saveInvoice', () => {
  it("drops the choice of prices with VAT from a non-payer's invoice and its items", () => {
    const { supplier } = fixtureInvoice();
    const data = saveInvoice(emptyAppData(), fixtureWithVat({ supplier }), 'a');
    expect(data.invoices[0]).not.toHaveProperty('pricesWithVat');
    expect(data.items).toEqual([{ description: 'Kniha', unit: 'ks', unitPriceCents: 10_000, vatRate: 21 }]);
    expect(invoiceTotals(data.invoices[0]!).totalCents).toBe(10_000);
  });

  it('stores the invoice without empty rows and remembers its customer and items', () => {
    const data = saveInvoice(emptyAppData(), invoice('2026-09-001'), '2026-09-02T10:00:00Z');
    expect(data.invoices).toHaveLength(1);
    expect(data.invoices[0]?.items).toHaveLength(1);
    expect(data.invoices[0]?.paid).toBe(false);
    expect(data.invoices[0]?.savedAt).toBe('2026-09-02T10:00:00Z');
    expect(data.customers.map((c) => c.name)).toEqual(['Odběratel Test a.s.']);
    expect(data.items).toEqual([{ description: 'Vývoj', unit: 'ks', unitPriceCents: 80_000, vatRate: 0 }]);
  });

  it('updates the invoice with the same id and keeps its paid state', () => {
    let data = saveInvoice(emptyAppData(), invoice('2026-09-001'), 'a');
    data = setPaid(data, '2026-09-001', '2026-09-10');
    const changed = invoice('2026-09-001');
    changed.items[0]!.unitPriceCents = 90_000;
    data = saveInvoice(data, changed, 'b');
    expect(data.invoices).toHaveLength(1);
    expect(data.invoices[0]?.paid).toBe(true);
    expect(data.invoices[0]?.paidAt).toBe('2026-09-10');
    expect(data.invoices[0]?.items[0]?.unitPriceCents).toBe(90_000);
    expect(data.items[0]?.unitPriceCents).toBe(90_000);
  });

  it('puts back an edited invoice that is no longer saved, paid as the edit holds it', () => {
    let data = saveInvoice(emptyAppData(), invoice('2026-09-001'), 'a', true);
    data = setPaid(data, '2026-09-001', '2026-09-10');
    const edited = { ...structuredClone(data.invoices[0]!), note: 'Děkujeme.' };
    const restored = saveInvoice(deleteInvoice(data, '2026-09-001'), edited, 'b', false);
    expect(restored.invoices).toEqual([{ ...edited, savedAt: 'b' }]);
    expect(restored.invoices[0]).toMatchObject({ paid: true, paidAt: '2026-09-10' });
    // Never the other way round: the stored paid state wins over what an open editor still holds.
    const stale = { ...edited, paid: false, paidAt: null };
    expect(saveInvoice(data, stale, 'c', false).invoices[0]).toMatchObject({ paid: true, paidAt: '2026-09-10' });
  });

  it('never stores a new invoice as paid', () => {
    const copy = { ...invoice('2026-09-001'), paid: true, paidAt: '2026-09-10' };
    const data = saveInvoice(emptyAppData(), copy, 'a', true);
    expect(data.invoices[0]).toMatchObject({ paid: false, paidAt: null });
  });

  it('keeps the stored sent and reminded dates when an older edit is saved', () => {
    const stored = { ...invoice('2026-09-001'), sentAt: '2026-09-03', remindedAt: '2026-09-20' };
    const stale = { ...invoice('2026-09-001'), note: 'Děkujeme.' };
    const data = saveInvoice({ ...emptyAppData(), invoices: [stored] }, stale, 'b');
    expect(data.invoices[0]).toMatchObject({ note: 'Děkujeme.', sentAt: '2026-09-03', remindedAt: '2026-09-20' });
  });

  it('never stores a new invoice as sent or reminded', () => {
    const copy = { ...invoice('2026-09-001'), sentAt: '2026-09-03', remindedAt: '2026-09-20' };
    const data = saveInvoice(emptyAppData(), copy, 'a', true);
    expect(data.invoices[0]).toMatchObject({ sentAt: null, remindedAt: null });
  });

  it('refuses a number another invoice already uses', () => {
    const data = saveInvoice(emptyAppData(), invoice('2026-09-001'), 'a');
    const other = { ...invoice('2026-09-001'), id: 'other' };
    expect(() => saveInvoice(data, other, 'b')).toThrow('Faktura s číslem 2026-09-001 už existuje.');
    expect(() => saveInvoice(data, { ...other, number: ' 2026-09-001 ' }, 'b')).toThrow('už existuje');
  });

  it('keeps one customer per IČO and lists invoices newest first', () => {
    let data = saveInvoice(emptyAppData(), invoice('2026-09-001'), 'a');
    data = saveInvoice(data, invoice('2026-09-002', 'Odběratel Test s.r.o.'), 'b');
    data = saveInvoice(data, invoice('2026-09-003', 'Beta', '98765434'), 'c');
    expect(data.customers.map((c) => c.name)).toEqual(['Beta', 'Odběratel Test s.r.o.']);
    expect(data.invoices.map((i) => i.number)).toEqual(['2026-09-003', '2026-09-002', '2026-09-001']);
  });

  it('stores 2026-1000 above 2026-999', () => {
    let data = saveInvoice(emptyAppData(), invoice('2026-1000'), 'a');
    data = saveInvoice(data, invoice('2026-999'), 'b');
    expect(data.invoices.map((i) => i.number)).toEqual(['2026-1000', '2026-999']);
  });

  it('stores a copy: a later edit of the draft does not change the saved invoice', () => {
    const draft = invoice('2026-09-001');
    const data = saveInvoice(emptyAppData(), draft, 'a');
    draft.customer.name = 'Changed';
    draft.supplier.party.name = 'Changed';
    expect(data.invoices[0]?.customer.name).toBe('Odběratel Test a.s.');
    expect(data.invoices[0]?.supplier.party.name).toBe('Ukázka s.r.o.');
    expect(data.customers[0]?.name).toBe('Odběratel Test a.s.');
  });

  it('keeps the total of a saved invoice when the profile later becomes a VAT payer', () => {
    let data: AppData = { ...emptyAppData(), supplier: fixtureProfile({ vatPayer: false }) };
    const blank = createBlankInvoice(data, '2026-09-02', () => 'row');
    const issued = { ...blank, customer: invoice('x').customer, items: [item('Vývoj', '1', 10_000, 21)] };
    data = saveInvoice(data, issued, 'a');
    data = { ...data, supplier: fixtureProfile({ vatPayer: true }) };
    const saved = data.invoices[0]!;
    expect(invoiceTotals(saved).totalCents).toBe(10_000);
  });
});

describe('saveInvoice of an imported invoice', () => {
  const imported = (second: ReturnType<typeof item>) =>
    fixtureInvoice({ items: [item('Vývoj webu', '1', 100_040, 0, 'souhrn'), second] });
  const remembered = (second: ReturnType<typeof item>) =>
    saveInvoice(emptyAppData(), imported(second), '2026-09-02T10:00:00Z').items.map((entry) => entry.description);

  it('does not remember the rounding of the import as an item to offer', () => {
    expect(remembered(item('Zaokrouhlení', '1', -40, 0, 'zaokrouhleni'))).toEqual(['Vývoj webu']);
  });

  it('remembers the line the user rewrote the rounding into', () => {
    expect(remembered(item('Doprava', '1', 50_000, 0, 'zaokrouhleni'))).toEqual(['Vývoj webu', 'Doprava']);
  });
});

describe('saveInvoice with a reverse charge item', () => {
  it('stores it for a VAT payer as marked, and remembers it so', () => {
    const data = saveInvoice(emptyAppData(), fixtureReverseCharge(), 'a');
    expect(data.invoices[0]?.items.map((i) => i.vatRate)).toEqual([21, 12, 0, 'reverseCharge']);
    expect(data.items.find((i) => i.description === 'Montáž')?.vatRate).toBe('reverseCharge');
  });

  it('stores it for a non-payer as 0 % with the same total, and remembers it so', () => {
    const { supplier } = fixtureReverseCharge();
    const nonPayer = fixtureReverseCharge({ supplier: { ...supplier, vatPayer: false } });
    const data = saveInvoice(emptyAppData(), nonPayer, 'a');
    expect(data.invoices[0]?.items.map((i) => i.vatRate)).toEqual([21, 12, 0, 0]);
    expect(data.items.find((i) => i.description === 'Montáž')?.vatRate).toBe(0);
    expect(invoiceTotals(data.invoices[0]!).totalCents).toBe(805_500);
  });
});

describe('deleting', () => {
  it('removes an invoice, a customer or a catalog item', () => {
    let data = saveInvoice(emptyAppData(), invoice('2026-09-001'), 'a');
    data = saveInvoice(data, invoice('2026-09-002', 'Beta', '98765434'), 'b');
    data = deleteInvoice(data, '2026-09-001');
    expect(data.invoices.map((i) => i.id)).toEqual(['2026-09-002']);
    data = deleteCustomer(data, { ...data.customers[0]! });
    expect(data.customers.map((c) => c.name)).toEqual(['Odběratel Test a.s.']);
    data = deleteCatalogItem(data, ' vývoj ');
    expect(data.items).toEqual([]);
  });
});

describe('a customer whose IČO was typed with spaces', () => {
  const spaced = () => saveInvoice(emptyAppData(), invoice('2026-09-001', 'Alfa', '900 000 05'), 'a');

  it('is remembered once, as the last saved invoice names them', () => {
    const data = saveInvoice(spaced(), invoice('2026-09-002', 'Alfa', '90000005'), 'b');
    expect(data.customers.map(({ ico }) => ico)).toEqual(['90000005']);
  });

  it('is deleted under either spelling', () => {
    const data = spaced();
    expect(deleteCustomer(data, { ...data.customers[0]!, ico: '90000005' }).customers).toEqual([]);
  });

  it('is not added again by an import', () => {
    const incoming = invoice('2026-09-002', 'Alfa', '90000005');
    expect(mergeCustomers(spaced().customers, [incoming]).added).toBe(0);
  });
});

describe('a customer whose IČO fails its check', () => {
  const imported = (name: string, ico: string) => ({
    ...invoice('x', name, ico).customer,
    street: '',
    city: '',
    zip: '',
  });
  const listed = (data: { customers: { name: string; ico: string }[] }) =>
    data.customers.map(({ name, ico }) => [name, ico]);

  it.each([
    ['an IČO that fails its check', '12345678'],
    ['no IČO', ''],
  ])('is replaced when an invoice of that name brings a valid IČO for one saved with %s', (_, ico) => {
    const data = { ...emptyAppData(), customers: [imported('Alfa', ico), imported('Beta', '12345678')] };
    expect(listed(saveInvoice(data, invoice('2026-09-001', 'ALFA', '90000005'), 'a'))).toEqual([
      ['ALFA', '90000005'],
      ['Beta', '12345678'],
    ]);
  });

  describe('on an invoice of the one saved customer of that name with a valid IČO', () => {
    const saved = (ico: string, street: string, dic = '') => ({ ...imported('Alfa', ico), street, dic });
    const mistyped = (details: Partial<Party>) => {
      const issued = invoice('2026-09-001', 'ALFA', '12345678');
      return { ...issued, customer: { ...issued.customer, street: 'Nová 2', city: '', zip: '', ...details } };
    };

    it('keeps the name and IČO of the saved customer, with the address of the invoice', () => {
      const data = { ...emptyAppData(), customers: [imported('Beta', '90000013'), saved('90000005', 'Stará 1')] };
      const after = saveInvoice(data, mistyped({}), 'a');
      expect(after.customers).toEqual([saved('90000005', 'Nová 2'), imported('Beta', '90000013')]);
      expect(after.invoices[0]?.customer.ico).toBe('12345678');
    });

    it('leaves one row where the customer was also saved with the mistyped IČO', () => {
      const data = { ...emptyAppData(), customers: [saved('12345678', 'Stará 1'), saved('90000005', 'Jiná 5')] };
      expect(saveInvoice(data, mistyped({}), 'a').customers).toEqual([saved('90000005', 'Nová 2')]);
    });

    it('keeps the saved address when the invoice has none', () => {
      const data = { ...emptyAppData(), customers: [{ ...saved('90000005', 'Stará 1'), city: 'Brno' }] };
      const after = saveInvoice(data, mistyped({ street: ' ' }), 'a');
      expect(after.customers).toEqual([{ ...saved('90000005', 'Stará 1'), city: 'Brno' }]);
    });

    it.each([
      ['takes a DIČ the invoice brings', 'CZ90000005', 'CZ90000005'],
      ['keeps the saved DIČ when the one of the invoice is made of the mistyped IČO', 'CZ12345678', 'CZ90000021'],
      ['keeps the saved DIČ when the invoice has none', '', 'CZ90000021'],
    ])('%s', (_, dic, stored) => {
      const data = { ...emptyAppData(), customers: [saved('90000005', 'Stará 1', 'CZ90000021')] };
      expect(saveInvoice(data, mistyped({ dic }), 'a').customers).toEqual([saved('90000005', 'Nová 2', stored)]);
    });
  });

  it('is added next to two saved customers of that name with a valid IČO', () => {
    const data = { ...emptyAppData(), customers: [imported('Alfa', '90000005'), imported('Alfa', '90000013')] };
    expect(listed(saveInvoice(data, invoice('2026-09-001', 'Alfa', '12345678'), 'a'))).toEqual([
      ['Alfa', '12345678'],
      ['Alfa', '90000005'],
      ['Alfa', '90000013'],
    ]);
  });

  it('is not the saved customer of that name with a valid IČO when the invoice has no IČO at all', () => {
    const data = { ...emptyAppData(), customers: [imported('Alfa', '90000005')] };
    expect(listed(saveInvoice(data, invoice('2026-09-001', 'Alfa', ''), 'a'))).toEqual([
      ['Alfa', ''],
      ['Alfa', '90000005'],
    ]);
  });

  it('leaves the saved customer of that name with another valid IČO when an invoice brings a valid one', () => {
    const data = { ...emptyAppData(), customers: [imported('Alfa', '90000013'), imported('Alfa', '')] };
    expect(listed(saveInvoice(data, invoice('2026-09-001', 'Alfa', '90000005'), 'a'))).toEqual([
      ['Alfa', '90000005'],
      ['Alfa', '90000013'],
    ]);
  });

  it('does not replace another company saved with the same IČO', () => {
    const data = { ...emptyAppData(), customers: [imported('Alfa', '12345678'), imported('Beta', '12345678')] };
    expect(listed(saveInvoice(data, invoice('2026-09-001', 'Beta', '12345678'), 'a'))).toEqual([
      ['Beta', '12345678'],
      ['Alfa', '12345678'],
    ]);
  });

  it('is deleted alone when older data holds a second one of its name', () => {
    const data = { ...emptyAppData(), customers: [imported('Alfa', '12345678'), imported('Alfa', '87654321')] };
    expect(listed(deleteCustomer(data, { ...data.customers[1]! }))).toEqual([['Alfa', '12345678']]);
  });
});

describe('setPaid', () => {
  it('marks paid with a date and unpaid with null', () => {
    let data = saveInvoice(emptyAppData(), invoice('2026-09-001'), 'a');
    data = setPaid(data, '2026-09-001', '2026-09-10');
    expect(data.invoices[0]).toMatchObject({ paid: true, paidAt: '2026-09-10' });
    data = setPaid(data, '2026-09-001', null);
    expect(data.invoices[0]).toMatchObject({ paid: false, paidAt: null });
  });
});

describe('setSent', () => {
  it('undoes the sent date and nothing else', () => {
    const marked = {
      ...invoice('2026-09-001'),
      paid: true,
      paidAt: '2026-09-25',
      sentAt: '2026-09-03',
      remindedAt: '2026-09-20',
      savedAt: 'a',
    };
    const data = setSent({ ...emptyAppData(), invoices: [marked] }, '2026-09-001', null);
    expect(data.invoices).toEqual([{ ...marked, sentAt: null }]);
  });
});

describe('correctMarkDate', () => {
  const marked = {
    ...invoice('2026-09-001'),
    paid: true,
    paidAt: '2026-09-25',
    sentAt: '2026-09-03',
    remindedAt: '2026-09-20',
    savedAt: 'a',
  };

  it.each([
    ['sent', { sentAt: '2026-09-04' }],
    ['reminded', { remindedAt: '2026-09-04' }],
    ['paid', { paidAt: '2026-09-04' }],
  ] as const)('changes the %s date and nothing else', (mark, changed) => {
    const data = { ...emptyAppData(), invoices: [marked] };
    const result = correctMarkDate(data, '2026-09-001', mark, '2026-09-04', '2026-09-30');
    expect(result.invoices).toEqual([{ ...marked, ...changed }]);
  });

  it.each([null, ''])('gives a paid invoice with the payment date %j one', (paidAt) => {
    const data = { ...emptyAppData(), invoices: [{ ...marked, paidAt }] };
    const result = correctMarkDate(data, '2026-09-001', 'paid', '2026-09-04', '2026-09-30');
    expect(result.invoices).toEqual([{ ...marked, paidAt: '2026-09-04' }]);
  });
});

describe('limits of the saved lists', () => {
  const party = (n: number) => ({ name: `Firma ${n}`, street: '', city: '', zip: '', ico: '', dic: '' });

  it('keeps the most recently used customers and items up to the limit', () => {
    const full: AppData = {
      ...emptyAppData(),
      customers: Array.from({ length: LIMITS.customers }, (_, n) => party(n)),
      items: Array.from({ length: LIMITS.catalog }, (_, n) => ({
        description: `Položka ${n}`,
        unit: 'ks',
        unitPriceCents: 100,
        vatRate: 0 as const,
      })),
    };
    const data = saveInvoice(full, invoice('2026-09-001', 'Nová firma', ''), 'a');
    expect(data.customers).toHaveLength(LIMITS.customers);
    expect(data.customers[0]?.name).toBe('Nová firma');
    expect(data.customers.some((c) => c.name === `Firma ${LIMITS.customers - 1}`)).toBe(false);
    expect(data.items).toHaveLength(LIMITS.catalog);
    expect(data.items[0]?.description).toBe('Vývoj');
    expect(() => parseAppData(JSON.stringify(data))).not.toThrow();
  });

  it('refuses the invoice over 10 000 in Czech, and data at the limit loads back', () => {
    const invoices = Array.from({ length: LIMITS.invoices }, (_, n) =>
      fixtureInvoice({ id: `f${n}`, number: `F${n}`, items: [item('x', '1', 100)] }),
    );
    const full: AppData = { ...emptyAppData(), invoices };
    const next = invoice('2026-09-001');
    expect(saveProblem(full, next)).toBe('Invoo pojme nejvýš 10 000 faktur. Stáhni si zálohu a starší faktury smaž.');
    expect(() => saveInvoice(full, next, 'a')).toThrow('nejvýš 10 000 faktur');
    expect(saveProblem(full, { ...invoices[0]!, note: 'úprava' })).toBeNull();
    expect(parseAppData(JSON.stringify(full)).invoices).toHaveLength(LIMITS.invoices);
  });
});

describe('a new invoice next to the saved ones', () => {
  const issued = invoice('2026-09-001');
  const data = saveInvoice(emptyAppData(), issued, 'a', true);

  it('is refused when its number is taken, whatever its id', () => {
    const taken = 'Faktura s číslem 2026-09-001 už existuje.';
    expect(saveProblem(data, { ...issued, note: 'z druhé záložky' }, true)).toBe(taken);
    expect(saveProblem(data, { ...issued, id: 'other' }, true)).toBe(taken);
    expect(() => saveInvoice(data, { ...issued, note: 'z druhé záložky' }, 'b', true)).toThrow(taken);
  });

  it('is refused when only its id is taken: it is another invoice, not an edit of that one', () => {
    const renumbered = { ...issued, number: '2026-09-002' };
    expect(saveProblem(data, renumbered, true)).toBe(ID_TAKEN);
    expect(() => saveInvoice(data, renumbered, 'b', true)).toThrow(ID_TAKEN);
    expect(saveProblem(data, renumbered, false)).toBeNull();
    expect(saveProblem(data, renumbered)).toBeNull();
  });

  it('is saved under a free id and number, and an edit keeps replacing the invoice with its id', () => {
    const second = saveInvoice(data, invoice('2026-09-002'), 'b', true);
    expect(second.invoices.map((i) => i.id)).toEqual(['2026-09-002', '2026-09-001']);
    const edited = saveInvoice(second, { ...issued, note: 'úprava' }, 'c', false);
    expect(edited.invoices.map((i) => i.note)).toEqual(['', 'úprava']);
    expect(saveProblem(second, { ...issued, note: 'úprava' }, false)).toBeNull();
  });
});

describe('zeroRateOrigin', () => {
  const entry = { description: 'Vývoj', unit: 'ks', unitPriceCents: 10_000, vatRate: 0 as const };
  const saved = (savedAt: string, vatPayer: boolean, unitPriceCents = 10_000) =>
    fixtureInvoice({
      savedAt,
      supplier: { ...fixtureInvoice().supplier, vatPayer },
      items: [item(' vývoj ', '1', unitPriceCents)],
    });

  it.each([
    ['the newest writer is a non-payer', [saved('2026-02', false), saved('2026-01', true)], 'nonPayer'],
    ['a payer saved it after a non-payer', [saved('2026-01', false), saved('2026-02', true)], 'payer'],
    ['only an older invoice at another price is left', [saved('2026-01', false, 9_000)], 'unknown'],
    ['no invoice holds it', [], 'unknown'],
    [
      "a payer's migrated row holds it",
      [{ ...saved('2026-01', true), items: [{ ...item('Vývoj', '1', 10_000), id: '1' }] }],
      'unknown',
    ],
  ])('answers when %s', (_case, invoices, expected) => {
    expect(zeroRateOrigin(entry, invoices)).toBe(expected);
  });

  it('does not take a credit note for the invoice that wrote the rate', () => {
    const invoice = saved('2026-01', true);
    const credit = { ...fixtureCredit(invoice), savedAt: '2026-03', supplier: saved('', false).supplier };
    expect(zeroRateOrigin(entry, [invoice, credit])).toBe('payer');
  });
});
