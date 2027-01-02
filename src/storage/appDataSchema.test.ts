import { describe, expect, it } from 'vitest';
import {
  FIXTURE_LOGO,
  fixtureCredit,
  fixtureDiscounted,
  fixtureInvoice,
  fixtureItem,
  fixtureProfile,
  fixtureReverseCharge,
  fixtureWithVat,
} from '../test/invoiceFixture';
import type { Invoice } from '../domain/invoice';
import { invoiceTotals } from '../domain/invoiceTotals';
import { emptyAppData, type AppData } from './appData';
import { parseAppData, parseDraft } from './appDataSchema';
import { olderAppData } from '../test/olderAppData';
import { backupText } from './backupFile';

const NOT_INVOO = 'Soubor není záloha Invoo.';

function validData(): AppData {
  return {
    ...emptyAppData(),
    supplier: fixtureProfile(),
    invoices: [fixtureInvoice()],
    customers: [fixtureInvoice().customer],
    items: [{ description: 'Vývoj', unit: 'h', unitPriceCents: 80_000, vatRate: 21 }],
    lastBackupAt: '2026-09-30',
  };
}

/** Valid data with one invoice field replaced by a raw JSON value. */
function withInvoiceField(key: string, value: unknown): string {
  const data = JSON.parse(JSON.stringify(validData())) as { invoices: Record<string, unknown>[] };
  data.invoices[0]![key] = value;
  return JSON.stringify(data);
}

function withItemField(key: string, value: unknown): string {
  const data = JSON.parse(JSON.stringify(validData())) as { invoices: { items: Record<string, unknown>[] }[] };
  data.invoices[0]!.items[0]![key] = value;
  return JSON.stringify(data);
}

describe('parseAppData', () => {
  it('round-trips a valid export', () => {
    const data = validData();
    expect(parseAppData(JSON.stringify(data, null, 2))).toEqual(data);
    expect(parseAppData(JSON.stringify(emptyAppData()))).toEqual(emptyAppData());
    expect(parseAppData(String.fromCharCode(0xfeff) + JSON.stringify(data))).toEqual(data);
  });

  it('rejects files that are not an Invoo backup', () => {
    expect(() => parseAppData('not json')).toThrow('Soubor není platný JSON.');
    expect(() => parseAppData('[]')).toThrow(NOT_INVOO);
    expect(() => parseAppData('null')).toThrow(NOT_INVOO);
    expect(() => parseAppData('"text"')).toThrow(NOT_INVOO);
    expect(() => parseAppData(JSON.stringify({ ...emptyAppData(), version: '2' }))).toThrow(NOT_INVOO);
  });

  it('says so when a backup is from a newer Invoo', () => {
    expect(() => parseAppData(JSON.stringify({ ...emptyAppData(), version: 9 }))).toThrow(
      'Záloha je z novější verze Invoo. Načti novou verzi aplikace a zkus to znovu.',
    );
  });

  it('rejects a file over 10 MB before parsing it', () => {
    expect(() => parseAppData(' '.repeat(10 * 1024 * 1024 + 1))).toThrow('Soubor je příliš velký (nejvýš 10 MB).');
  });

  it('restores a compact backup of as much data as localStorage holds (about 5 million characters)', () => {
    const invoices = Array.from({ length: 2_700 }, (_, n) =>
      fixtureInvoice({ id: `f${n}`, number: `2026-${n}`, note: 'Poznámka '.repeat(220) }),
    );
    const text = backupText({ ...emptyAppData(), invoices });
    expect(text.length).toBeGreaterThan(5_242_880);
    expect(text).not.toContain('\n');
    expect(parseAppData(text).invoices).toHaveLength(2_700);
  });

  it('rejects counts over the limits', () => {
    const invoices = Array.from({ length: 10_001 }, () => ({}));
    expect(() => parseAppData(JSON.stringify({ ...emptyAppData(), invoices }))).toThrow(
      'Záloha má příliš mnoho faktur.',
    );
    const items = Array.from({ length: 201 }, (_, i) => fixtureItem(`p${i}`, '1', 100, 0, `p${i}`));
    expect(() => parseAppData(withInvoiceField('items', items))).toThrow('faktura 1 má příliš mnoho položek.');
    expect(() => parseAppData(withInvoiceField('note', 'x'.repeat(2_001)))).toThrow('příliš dlouhý text');
  });

  it('rejects wrong types and values field by field', () => {
    const invalid = 'Záloha obsahuje neplatný údaj';
    expect(() => parseAppData(withItemField('vatRate', 15))).toThrow(invalid);
    expect(() => parseAppData(withItemField('unitPriceCents', 1.5))).toThrow(invalid);
    expect(() => parseAppData(withItemField('unitPriceCents', '100'))).toThrow(invalid);
    expect(() => parseAppData(withItemField('unitPriceCents', 1e300))).toThrow(invalid);
    expect(() => parseAppData(withItemField('quantity', '1,5'))).toThrow(invalid);
    expect(() => parseAppData(withItemField('quantity', 2))).toThrow(invalid);
    expect(() => parseAppData(withInvoiceField('issueDate', '2026-13-45'))).toThrow(invalid);
    expect(() => parseAppData(withInvoiceField('variableSymbol', '12345678901'))).toThrow(invalid);
    expect(() => parseAppData(withInvoiceField('id', '<img src=x>'))).toThrow(invalid);
    expect(() => parseAppData(withInvoiceField('paid', 'yes'))).toThrow(invalid);
    expect(() => parseAppData(withInvoiceField('customer', null))).toThrow(invalid);
  });

  it('rejects a line total over the limit', () => {
    const data = validData();
    data.invoices[0]!.items = [fixtureItem('Velká', '100', 100_000_000_000)];
    expect(() => parseAppData(JSON.stringify(data))).toThrow('částka');
  });

  it('rejects two invoices with the same number', () => {
    const data = validData();
    data.invoices.push({ ...fixtureInvoice(), id: 'other' });
    expect(() => parseAppData(JSON.stringify(data))).toThrow('dvě faktury');
  });

  it('never pollutes a prototype and drops unknown keys', () => {
    // Written as text: assigning __proto__ in code would set the prototype instead of adding a key.
    const text = JSON.stringify(validData())
      .replace('"version":8', '"version":8,"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}')
      .replace('"id":"2026-09-001"', '"__proto__":{"polluted":true},"extra":1,"id":"2026-09-001"');
    expect(text).toContain('"version":8,"__proto__":{"polluted":true}');
    expect(text).toContain('"extra":1');
    const data = parseAppData(text);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.keys(data)).toEqual([
      'version',
      'supplier',
      'invoices',
      'customers',
      'items',
      'logos',
      'lastBackupAt',
    ]);
    expect(Object.getPrototypeOf(data.invoices[0])).toBe(Object.prototype);
    expect((data.invoices[0] as unknown as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects deep nesting in a known field', () => {
    const deep = '['.repeat(5_000) + ']'.repeat(5_000);
    expect(() => parseAppData(`{"version":2,"supplier":null,"invoices":[${deep}],"customers":[],"items":[]}`)).toThrow(
      'Záloha obsahuje neplatný údaj',
    );
  });
});

describe('parseDraft', () => {
  it('reads a valid draft and returns null for anything else', () => {
    const draft = fixtureInvoice({ items: [fixtureItem('', '1', 0)] });
    expect(parseDraft(JSON.stringify(draft))).toEqual(draft);
    expect(parseDraft('{')).toBeNull();
    expect(parseDraft('{"id":"x"}')).toBeNull();
  });
});

describe('parseDraft with an amount still being typed', () => {
  it('keeps a draft whose line is over the limit (the editor refuses to save it)', () => {
    const draft = fixtureInvoice({ items: [fixtureItem('Velká', '1000000', 100_000_000_000)] });
    expect(parseDraft(JSON.stringify(draft))).toEqual(draft);
    expect(() => parseAppData(JSON.stringify({ ...emptyAppData(), invoices: [draft] }))).toThrow('částka');
  });
});

type Raw = Record<string, unknown> & { supplier: Record<string, unknown>; invoices: Record<string, unknown>[] };

/** Valid data whose profile and one invoice print a stored logo. */
function dataWithLogo(): AppData {
  const data = validData();
  data.logos = [{ id: 'logo-1', dataUrl: FIXTURE_LOGO }];
  data.supplier!.appearance = { template: 'minimal', accent: '#1d4ed8', logoId: 'logo-1', brandFooter: true };
  data.invoices[0]!.appearance = { template: 'klasik', accent: '#ff5b1f', logoId: 'logo-1', brandFooter: false };
  return data;
}

/** The valid data as raw JSON, changed by `change`, as text. */
function changed(change: (raw: Raw) => void): string {
  const raw = JSON.parse(JSON.stringify(dataWithLogo())) as Raw;
  change(raw);
  return JSON.stringify(raw);
}

const invoiceLook = (raw: Raw) => raw.invoices[0]!.appearance as Record<string, unknown>;

describe('looks and logos (since version 3)', () => {
  it('reads a v2 file with every field as it was, the default look and no logos', () => {
    const current = validData();
    const read = parseAppData(olderAppData(current));
    expect(read).toEqual(current);
    expect(read.version).toBe(8);
    expect(read.invoices[0]!.appearance).toEqual({ template: 'invoo', accent: null, logoId: null, brandFooter: true });
    expect(read.supplier!.appearance).toEqual({ template: 'invoo', accent: null, logoId: null, brandFooter: true });
  });

  it('gives a v2 file the default look even when it carries one', () => {
    const text = changed((raw) => {
      raw.version = 2;
      invoiceLook(raw).template = 'evil';
    });
    expect(parseAppData(text).invoices[0]!.appearance).toEqual(validData().invoices[0]!.appearance);
  });

  it('round-trips a backup with a logo', () => {
    const data = dataWithLogo();
    expect(parseAppData(backupText(data))).toEqual(data);
  });

  it('refuses a hostile look or logo with a Czech message', () => {
    const at = (path: string) => `Záloha obsahuje neplatný údaj: ${path}.`;
    const cases: [(raw: Raw) => void, string][] = [
      [(raw) => (invoiceLook(raw).template = 'evil'), at('faktura 1, vzhled, template')],
      [(raw) => (invoiceLook(raw).template = '__proto__'), at('faktura 1, vzhled, template')],
      [(raw) => (invoiceLook(raw).accent = '#FFF'), at('faktura 1, vzhled, accent')],
      [(raw) => (invoiceLook(raw).accent = '#ff5b1f;background:url(x)'), at('faktura 1, vzhled, accent')],
      [(raw) => (invoiceLook(raw).logoId = 'logo-9'), at('faktura 1, vzhled, logoId')],
      [(raw) => (invoiceLook(raw).logoId = '../logo'), at('faktura 1, vzhled, logoId')],
      [(raw) => (invoiceLook(raw).brandFooter = 'yes'), at('faktura 1, vzhled, brandFooter')],
      [(raw) => delete raw.invoices[0]!.appearance, at('faktura 1, vzhled')],
      [
        (raw) => ((raw.supplier.appearance as Record<string, unknown>).logoId = 'logo-2'),
        at('profil dodavatele, vzhled, logoId'),
      ],
      [(raw) => delete raw.logos, at('záloha, logos')],
      [
        (raw) => (raw.logos = [{ id: 'logo-1', dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }]),
        at('logo 1, dataUrl'),
      ],
      [(raw) => (raw.logos = [{ id: 'logo-1', dataUrl: 'https://example.invalid/logo.png' }]), at('logo 1, dataUrl')],
      [
        (raw) => (raw.logos = [{ id: 'logo-1', dataUrl: FIXTURE_LOGO + 'A'.repeat(50_000) }]),
        'příliš dlouhý text: logo 1, dataUrl',
      ],
      [(raw) => (raw.logos = [{ id: 'x', dataUrl: FIXTURE_LOGO }]), at('logo 1, id')],
      [
        (raw) =>
          (raw.logos = [
            { id: 'logo-1', dataUrl: FIXTURE_LOGO },
            { id: 'logo-1', dataUrl: FIXTURE_LOGO },
          ]),
        'dvě loga',
      ],
      [
        (raw) => (raw.logos = Array.from({ length: 21 }, (_, i) => ({ id: `logo-${i + 1}`, dataUrl: FIXTURE_LOGO }))),
        'Záloha má příliš mnoho log.',
      ],
    ];
    for (const [change, message] of cases) expect(() => parseAppData(changed(change)), message).toThrow(message);
  });

  it('drops prototype keys inside a look', () => {
    const text = backupText(dataWithLogo()).replace(
      '"template":"klasik"',
      '"__proto__":{"polluted":true},"template":"klasik"',
    );
    expect(text).toContain('__proto__');
    const look = parseAppData(text).invoices[0]!.appearance;
    expect(Object.keys(look)).toEqual(['template', 'accent', 'logoId', 'brandFooter']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect((look as unknown as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('leaves out logos nothing uses', () => {
    const text = changed((raw) => {
      (raw.logos as unknown[]).push({ id: 'logo-2', dataUrl: FIXTURE_LOGO });
      invoiceLook(raw).logoId = null;
      (raw.supplier.appearance as Record<string, unknown>).logoId = 'logo-2';
    });
    expect(parseAppData(text).logos).toEqual([{ id: 'logo-2', dataUrl: FIXTURE_LOGO }]);
  });
});

describe('sent and reminded dates (since version 4)', () => {
  it('are null in a v3 file with a logo and a paid invoice, whose other data stays the same', () => {
    const data = dataWithLogo();
    data.invoices[0] = { ...data.invoices[0]!, paid: true, paidAt: '2026-09-10' };
    const v3 = olderAppData(data, 3);
    expect(v3).toContain('"version":3');
    expect(v3).not.toContain('sentAt');
    const read = parseAppData(v3);
    expect(read).toEqual(data);
    expect(read).toMatchObject({ version: 8, invoices: [{ paidAt: '2026-09-10', sentAt: null, remindedAt: null }] });
  });

  it('are read back from a v4 backup', () => {
    const data = validData();
    data.invoices[0] = { ...data.invoices[0]!, sentAt: '2026-09-03', remindedAt: '2026-09-20' };
    expect(parseAppData(backupText(data)).invoices[0]).toMatchObject({
      sentAt: '2026-09-03',
      remindedAt: '2026-09-20',
    });
  });

  it('may be missing in a v4 file: not sent, not reminded', () => {
    const text = changed((raw) => {
      delete raw.invoices[0]!.sentAt;
      delete raw.invoices[0]!.remindedAt;
    });
    expect(parseAppData(text).invoices[0]).toMatchObject({ sentAt: null, remindedAt: null });
  });

  it.each(['', '2026-02-30', 5, {}])('refuse %j with a Czech message naming the field', (value) => {
    expect(() => parseAppData(withInvoiceField('sentAt', value))).toThrow(
      'Záloha obsahuje neplatný údaj: faktura 1, sentAt.',
    );
    expect(() => parseAppData(withInvoiceField('remindedAt', value))).toThrow(
      'Záloha obsahuje neplatný údaj: faktura 1, remindedAt.',
    );
  });
});

describe('parseDraft before version 3', () => {
  it('opens a draft without a look with the default one, and refuses an invalid look', () => {
    const draft = fixtureInvoice({
      appearance: { template: 'minimal', accent: null, logoId: null, brandFooter: true },
    });
    const raw = JSON.parse(JSON.stringify(draft)) as Record<string, unknown>;
    delete raw.appearance;
    expect(parseDraft(JSON.stringify(raw))).toEqual(fixtureInvoice());
    expect(parseDraft(JSON.stringify(draft))).toEqual(draft);
    expect(parseDraft(JSON.stringify({ ...draft, appearance: { ...draft.appearance, template: 'evil' } }))).toBeNull();
  });
});

describe('discounts (since version 5)', () => {
  const discountedData = (): AppData => ({ ...validData(), invoices: [fixtureDiscounted()] });

  it('are read back from a v5 backup', () => {
    const data = discountedData();
    expect(parseAppData(backupText(data))).toEqual(data);
  });

  it('are not added to a v4 file, whose totals stay the same', () => {
    const v4 = olderAppData(validData(), 4);
    expect(v4).toContain('"version":4');
    const [invoice] = parseAppData(v4).invoices;
    expect(invoice).not.toHaveProperty('discount');
    expect(invoice!.items[0]).not.toHaveProperty('discount');
    expect(invoiceTotals(invoice!)).toEqual({ baseCents: 800_000, vatCents: 0, totalCents: 800_000, rates: [] });
  });

  it.each([2, 3, 4])('are dropped from a v%i file, which never had them', (version) => {
    const text = JSON.stringify({ ...discountedData(), version });
    const [invoice] = parseAppData(text).invoices;
    expect(invoice).not.toHaveProperty('discount');
    // 8 000,00 with 21 % and 300,50 with 12 % VAT: 9 680,00 + 336,56.
    expect(invoiceTotals(invoice!).totalCents).toBe(1_001_656);
  });

  it('keep only their own keys', () => {
    const text = backupText(discountedData()).replace(
      '"discount":{"kind":"percent","basisPoints":1000}',
      '"discount":{"__proto__":{"polluted":true},"cents":5,"kind":"percent","basisPoints":1000}',
    );
    expect(text).toContain('__proto__');
    const { discount } = parseAppData(text).invoices[0]!;
    expect(discount).toEqual({ kind: 'percent', basisPoints: 1_000 });
    expect(Object.getPrototypeOf(discount)).toBe(Object.prototype);
  });

  const refused: [unknown, string][] = [
    [null, 'sleva'],
    [5, 'sleva'],
    [{}, 'sleva, kind'],
    [{ kind: 'x', cents: 5 }, 'sleva, kind'],
    [{ kind: 'percent', basisPoints: 0 }, 'sleva, basisPoints'],
    [{ kind: 'percent', basisPoints: 10_001 }, 'sleva, basisPoints'],
    [{ kind: 'percent', basisPoints: 1.5 }, 'sleva, basisPoints'],
    [{ kind: 'percent', basisPoints: '10' }, 'sleva, basisPoints'],
    [{ kind: 'amount', cents: 0 }, 'sleva, cents'],
    [{ kind: 'amount', cents: -1 }, 'sleva, cents'],
    [{ kind: 'amount', cents: 1e300 }, 'sleva, cents'],
    // The only line and so the sum is 8 000,00 Kč.
    [{ kind: 'amount', cents: 800_001 }, 'sleva'],
  ];

  it.each(refused)('refuse %j on an item with a Czech message naming the field', (discount, field) => {
    expect(() => parseAppData(withItemField('discount', discount))).toThrow(
      `Záloha obsahuje neplatný údaj: faktura 1, položka 1, ${field}.`,
    );
  });

  it.each(refused)('refuse %j on an invoice with a Czech message naming the field', (discount, field) => {
    expect(() => parseAppData(withInvoiceField('discount', discount))).toThrow(
      `Záloha obsahuje neplatný údaj: faktura 1, ${field}.`,
    );
  });

  it('stay in a draft even while an amount is too high', () => {
    const draft = fixtureInvoice({
      items: [{ ...fixtureItem('Vývoj', '1', 100), discount: { kind: 'amount', cents: 101 } }],
      discount: { kind: 'amount', cents: 5_000 },
    });
    expect(parseDraft(JSON.stringify(draft))).toEqual(draft);
  });
});

describe('the reverse charge (since version 6)', () => {
  const invalid = (path: string) => `Záloha obsahuje neplatný údaj: ${path}.`;
  const marked = { description: 'Montáž', unit: 'h', unitPriceCents: 50_000, vatRate: 'reverseCharge' as const };
  const markedData = (): AppData => ({ ...validData(), invoices: [fixtureReverseCharge()], items: [marked] });

  it('is read back from a backup, on an item and on a saved item', () => {
    expect(parseAppData(backupText(markedData()))).toEqual(markedData());
  });

  it('is not in a v5 file, whose discounts and totals stay the same', () => {
    const data: AppData = { ...validData(), invoices: [fixtureDiscounted()] };
    const v5 = olderAppData(data, 5);
    expect(v5).toContain('"version":5');
    const read = parseAppData(v5);
    expect(read).toEqual(data);
    expect(invoiceTotals(read.invoices[0]!).totalCents).toBe(765_720);
  });

  it.each([2, 3, 4, 5])('is refused in a v%i file, which never had it', (version) => {
    expect(() => parseAppData(JSON.stringify({ ...markedData(), version }))).toThrow(
      invalid('faktura 1, položka 4, vatRate'),
    );
    expect(() => parseAppData(JSON.stringify({ ...validData(), items: [marked], version }))).toThrow(
      invalid('uložená položka 1, vatRate'),
    );
  });

  it.each(['reverse', true, null, '21', 15, {}])('is not read from %j', (value) => {
    expect(() => parseAppData(withItemField('vatRate', value))).toThrow(invalid('faktura 1, položka 1, vatRate'));
  });

  it('is not turned on by an unknown key beside a rate', () => {
    const text = backupText({ ...validData(), invoices: [fixtureDiscounted()] }).replace(
      '"vatRate":21',
      '"reverseCharge":true,"vatRate":21',
    );
    expect(text).toContain('"reverseCharge":true');
    const item = parseAppData(text).invoices[0]!.items[0]!;
    expect(item).toEqual(fixtureDiscounted().items[0]);
  });

  it('is refused on the saved invoice of a non-payer', () => {
    const items = [fixtureItem('Vývoj', '1', 100), fixtureItem('Montáž', '1', 100, 'reverseCharge')];
    expect(() => parseAppData(withInvoiceField('items', items))).toThrow(invalid('faktura 1, položka 2, vatRate'));
  });

  it('stays in a draft whose supplier has become a non-payer', () => {
    const draft = fixtureInvoice({ items: [fixtureItem('Montáž', '1', 100, 'reverseCharge')] });
    expect(parseDraft(JSON.stringify(draft))).toEqual(draft);
  });
});

describe('credit notes (since version 7)', () => {
  const invalid = (path: string) => `Záloha obsahuje neplatný údaj: faktura 2, dobropis${path}.`;
  const original = fixtureDiscounted();
  const withCredit = (credit: Invoice): AppData => ({ ...validData(), invoices: [original, credit] });
  const part = fixtureCredit(
    original,
    { items: [fixtureItem('Vrácení', '1', 503, 21)], discount: undefined },
    // 21 % of 5,03 is 1,06.
    { refund: true, vatCents: { 21: 105 } },
  );

  /** A valid credit note with fields of its `creditOf` replaced by raw values, as text. */
  const withOrigin = (fields: Record<string, unknown>): string => {
    const credit = fixtureCredit(original);
    return JSON.stringify({
      ...validData(),
      invoices: [original, { ...credit, creditOf: { ...credit.creditOf, ...fields } }],
    });
  };

  it.each([
    ['whole', fixtureCredit(original), -765_720],
    ['partial, with a corrected VAT', part, -608],
  ])('are read back from a backup: %s', (_, credit, totalCents) => {
    const read = parseAppData(backupText(withCredit(credit)));
    expect(read).toEqual(withCredit(credit));
    expect(invoiceTotals(read.invoices[1]!).totalCents).toBe(totalCents);
  });

  it('are not in a v6 file, whose discounts, reverse charge and totals stay the same', () => {
    const data: AppData = {
      ...validData(),
      invoices: [original, fixtureReverseCharge({ id: 'b', number: '2026-09-002' })],
    };
    const v6 = olderAppData(data, 6);
    expect(v6).toContain('"version":6');
    const read = parseAppData(v6);
    expect(read).toEqual(data);
    expect(read.version).toBe(8);
    expect(read.invoices[0]).not.toHaveProperty('creditOf');
    expect(read.invoices.map((invoice) => invoiceTotals(invoice).totalCents)).toEqual([765_720, 936_720]);
  });

  it.each([2, 3, 4, 5, 6])('are refused in a v%i file instead of becoming income', (version) => {
    expect(() => parseAppData(JSON.stringify({ ...withCredit(fixtureCredit(original)), version }))).toThrow(
      invalid(''),
    );
  });

  it.each([[null], [[]], ['x'], [5]])('are refused when the key holds %j', (creditOf) => {
    const text = JSON.stringify({ ...validData(), invoices: [original, { ...fixtureCredit(original), creditOf }] });
    expect(() => parseAppData(text)).toThrow(invalid(''));
  });

  it.each<[Record<string, unknown>, string]>([
    [{ id: '../x' }, ', id'],
    [{ id: 'd2027-001' }, ', id'],
    [{ number: ' ' }, ', number'],
    [{ reason: '' }, ', reason'],
    [{ issueDate: '2026-02-30' }, ', issueDate'],
    [{ issueDate: '' }, ', issueDate'],
    [{ taxableSupplyDate: null }, ', taxableSupplyDate'],
    [{ refund: 'yes' }, ', refund'],
    [{ vatCents: null }, ', vatCents'],
    [{ vatCents: { 21: 1e9 } }, ', vatCents, 21'],
    [{ vatCents: { 21: 1.5 } }, ', vatCents, 21'],
    [{ vatCents: { 15: 1 } }, ', vatCents'],
    // The VAT at 12 % is 27,00.
    [{ vatCents: { 12: 2_751 } }, ', vatCents, 12'],
  ])('are refused with %j and a Czech message naming the field', (fields, path) => {
    expect(() => parseAppData(withOrigin(fields))).toThrow(invalid(path));
  });

  it('are refused with a reason over 300 characters', () => {
    expect(() => parseAppData(withOrigin({ reason: 'x'.repeat(301) }))).toThrow(
      'Záloha obsahuje příliš dlouhý text: faktura 2, dobropis, reason.',
    );
  });

  it('may have a VAT 0,50 off the computed one', () => {
    expect(invoiceTotals(parseAppData(withOrigin({ vatCents: { 12: 2_750 } })).invoices[1]!).vatCents).toBe(-131_270);
  });

  it('are refused with a VAT of a rate the document does not have', () => {
    const credit = fixtureCredit(fixtureInvoice(), {}, { vatCents: { 21: 0 } });
    expect(() => parseAppData(backupText(withCredit(credit)))).toThrow(invalid(', vatCents'));
  });

  it('are refused when they would add to the income', () => {
    const credit = fixtureCredit(original, { items: [fixtureItem('a', '1', -100, 21)], discount: undefined });
    expect(() => parseAppData(backupText(withCredit(credit)))).toThrow(invalid(', částka'));
  });

  it('are refused when they correct another credit note', () => {
    const second = fixtureCredit(fixtureCredit(original), { id: 'd2', number: 'D2027-002' });
    const data = { ...validData(), invoices: [fixtureCredit(original), second] };
    expect(() => parseAppData(backupText(data))).toThrow(invalid(', id'));
  });

  it('load without the invoice they correct', () => {
    const data = { ...validData(), invoices: [fixtureCredit(original)] };
    expect(parseAppData(backupText(data))).toEqual(data);
  });

  it('keep only their own keys', () => {
    const text = backupText(withCredit(part)).replace(
      '"refund":true',
      '"__proto__":{"polluted":true},"extra":1,"refund":true',
    );
    expect(text).toContain('"__proto__":{"polluted":true},"extra":1');
    const { creditOf } = parseAppData(text).invoices[1]!;
    expect(creditOf).toEqual(part.creditOf);
    expect(Object.getPrototypeOf(creditOf)).toBe(Object.prototype);
  });

  it('are never a draft, which is always a new invoice', () => {
    expect(parseDraft(JSON.stringify(fixtureCredit(original)))).not.toHaveProperty('creditOf');
  });
});

describe('prices with VAT (since version 8)', () => {
  const invalid = (path: string) => `Záloha obsahuje neplatný údaj: ${path}.`;
  const savedItem = {
    description: 'Kniha',
    unit: 'ks',
    unitPriceCents: 10_000,
    vatRate: 21 as const,
    pricesWithVat: true as const,
  };
  const original = fixtureWithVat();
  /** The last of three partial credit notes: 5,80 of VAT in 33,34, where VAT added to it would be 7,00. */
  const credit = fixtureCredit(
    original,
    { items: [fixtureItem('Snížení ceny', '1', 3_334, 21)] },
    { vatCents: { 21: 580 } },
  );
  const withVat: AppData = { ...validData(), invoices: [original, credit], items: [savedItem] };

  it('are read back from a backup: an invoice, its credit note with a corrected VAT and a saved item', () => {
    const read = parseAppData(backupText(withVat));
    expect(read).toEqual(withVat);
    expect(read.invoices.map((invoice) => invoiceTotals(invoice).vatCents)).toEqual([1_736, -580]);
  });

  it('are not in a v7 file, whose invoices and credit notes keep their totals', () => {
    const discounted = fixtureDiscounted();
    const data: AppData = { ...validData(), invoices: [discounted, fixtureCredit(discounted)] };
    const v7 = olderAppData(data, 7);
    expect(v7).toContain('"version":7');
    const read = parseAppData(v7);
    expect(read).toEqual(data);
    expect(read.version).toBe(8);
    expect(read.invoices[0]).not.toHaveProperty('pricesWithVat');
    expect(read.invoices.map((invoice) => invoiceTotals(invoice).totalCents)).toEqual([765_720, -765_720]);
  });

  it('are not turned on by a key in a v7 file, where it meant nothing', () => {
    const read = parseAppData(JSON.stringify({ ...withVat, invoices: [original], version: 7 }));
    expect(invoiceTotals(read.invoices[0]!).totalCents).toBe(12_100);
    expect(read.items[0]).not.toHaveProperty('pricesWithVat');
  });

  it.each([false, 1, 'true', null, {}])('are refused when the key holds %j', (pricesWithVat) => {
    expect(() => parseAppData(withInvoiceField('pricesWithVat', pricesWithVat))).toThrow(
      invalid('faktura 1, pricesWithVat'),
    );
    const items = [{ ...savedItem, pricesWithVat }];
    expect(() => parseAppData(JSON.stringify({ ...validData(), items }))).toThrow(
      invalid('uložená položka 1, pricesWithVat'),
    );
  });

  it('are left out of the saved invoice of a non-payer', () => {
    const read = parseAppData(withInvoiceField('pricesWithVat', true));
    expect(read).toEqual(validData());
  });

  it('do not lose a draft whose price went over the limit when VAT was added to it', () => {
    // 1 000 000 000,00 and 21 % of it.
    const draft = fixtureWithVat({ items: [fixtureItem('Most', '1', 121_000_000_000, 21)] });
    expect(parseDraft(JSON.stringify(draft))?.items).toEqual(draft.items);
  });

  it('stay in a draft, also while its supplier is a non-payer', () => {
    const draft = fixtureInvoice({ pricesWithVat: true });
    expect(parseDraft(JSON.stringify(draft))).toEqual(draft);
  });
});
