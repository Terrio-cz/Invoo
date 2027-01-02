import { describe, expect, it } from 'vitest';
import { emptyAppData, type AppData } from '../storage/appData';
import {
  fixtureCredit,
  fixtureDiscounted,
  fixtureInvoice,
  fixtureItem,
  fixtureProfile,
  fixtureReverseCharge,
  fixtureWithVat,
} from '../test/invoiceFixture';
import {
  buildCreditNote,
  creditRequest,
  findCreditProblem,
  issueCreditNote,
  remainingToCredit,
  type CreditAmount,
  type CreditRequest,
} from './creditNote';
import type { Invoice, InvoiceItem } from './invoice';
import { invoiceTotals } from './invoiceTotals';

const TODAY = '2027-01-05';
const NOW = '2027-01-05T10:00:00Z';

const dataWith = (...invoices: Invoice[]): AppData => ({ ...emptyAppData(), invoices });

function payer(items: InvoiceItem[], overrides: Partial<Invoice> = {}): Invoice {
  return fixtureInvoice({ supplier: fixtureDiscounted().supplier, items, ...overrides });
}

const request = (data: AppData, overrides: Partial<CreditRequest> = {}): CreditRequest => ({
  ...creditRequest(
    data.invoices.find(({ creditOf }) => !creditOf)!,
    data,
    TODAY,
  ),
  ...overrides,
});

const at21 = (cents: number): CreditAmount[] => [{ treatment: 21, cents }];
const at12 = (cents: number): CreditAmount[] => [{ treatment: 12, cents }];

/** Issues the credit notes one after another, each with the total expected of it. */
const issued = (original: Invoice, steps: [CreditRequest['amounts'], number][]): AppData =>
  steps.reduce(
    (data, [amounts, totalCents]) => issueCreditNote(data, request(data, { amounts }), totalCents, NOW),
    dataWith(original),
  );

/** The credit notes in the order they were issued. */
const creditsIn = (data: AppData) =>
  data.invoices.filter(({ creditOf }) => creditOf).sort((a, b) => (a.number < b.number ? -1 : 1));

describe('creditRequest', () => {
  it('is filled in for the whole invoice and can be issued as it is', () => {
    const data = dataWith(fixtureDiscounted());
    expect(request(data)).toEqual({
      originalId: '2026-09-001',
      number: 'D2027-001',
      issueDate: '2027-01-05',
      correctionDate: '2027-01-05',
      reason: 'Zrušení faktury',
      amounts: 'rest',
    });
    expect(findCreditProblem(data, request(data))).toBeNull();
  });

  it('moves the days of an invoice dated ahead, so that it can be issued too', () => {
    const data = dataWith(fixtureDiscounted({ issueDate: '2027-01-20', taxableSupplyDate: '2027-02-01' }));
    expect(request(data)).toMatchObject({ issueDate: '2027-01-20', correctionDate: '2027-02-01' });
    expect(findCreditProblem(data, request(data))).toBeNull();
  });
});

describe('a credit note of the whole invoice', () => {
  it('repeats the invoice with its own number, dates and marks, and refers to it', () => {
    const original = fixtureDiscounted({
      note: 'Děkujeme.',
      paid: true,
      paidAt: '2026-09-10',
      sentAt: '2026-09-03',
      remindedAt: '2026-09-20',
      savedAt: '2026-09-02T10:00:00Z',
    });
    const data = issueCreditNote(dataWith(original), request(dataWith(original)), -765_720, NOW);
    expect(creditsIn(data)).toEqual([
      {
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
        savedAt: '2027-01-05T10:00:00Z',
        creditOf: {
          id: '2026-09-001',
          number: '2026-09-001',
          issueDate: '2026-09-02',
          taxableSupplyDate: '2026-09-02',
          reason: 'Zrušení faktury',
          refund: true,
        },
      },
    ]);
  });

  it('keeps the supplier of the invoice after the profile changed', () => {
    const party = { ...fixtureProfile().party, name: 'Přejmenovaná s.r.o.' };
    const data = { ...dataWith(fixtureInvoice()), supplier: fixtureProfile({ party }) };
    expect(buildCreditNote(data, request(data)).supplier.party.name).toBe('Ukázka s.r.o.');
  });

  it('fills the details missing on a migrated invoice in from the profile, or asks for them', () => {
    const { supplier } = fixtureInvoice();
    const migrated = fixtureInvoice({ supplier: { ...supplier, party: { ...supplier.party, street: '' } } });
    const data = dataWith(migrated);
    expect(findCreditProblem(data, request(data))).toEqual({
      field: 'original',
      message: 'Na faktuře chybí tvoje údaje. Doplň je v Nastavení a pak dobropis vystav znovu.',
    });
    const withProfile = { ...data, supplier: fixtureProfile() };
    expect(findCreditProblem(withProfile, request(withProfile))).toBeNull();
    expect(buildCreditNote(withProfile, request(withProfile)).supplier.party.street).toBe('Vymyšlená 1');
  });

  it.each<[string, Invoice, number]>([
    ['discounts', fixtureDiscounted(), -765_720],
    ['the reverse charge', fixtureReverseCharge(), -936_720],
    [
      'a migrated line total',
      fixtureInvoice({ items: [{ ...fixtureItem('Práce', '1', 33_333), legacyLineCents: 33_334 }] }),
      -33_334,
    ],
    [
      'an imported rounding',
      payer([
        fixtureItem('Souhrn', '1', 99_960, 21, 'souhrn'),
        fixtureItem('Zaokrouhlení', '1', 48, 0, 'zaokrouhleni'),
      ]),
      -121_000,
    ],
  ])('leaves nothing of an invoice with %s', (_, original, totalCents) => {
    const { invoices } = issued(original, [['rest', totalCents]]);
    expect(remainingToCredit(original, invoices)).toEqual({ groups: [], roundingCents: 0, totalCents: 0 });
  });

  it('is what asking for all of every positive rate gives, a negative line included', () => {
    const original = payer([fixtureItem('Práce', '1', 10_000, 21), fixtureItem('Vratka', '1', -5_000, 0)]);
    const [credit] = creditsIn(issued(original, [[at21(10_000), -7_100]]));
    expect(credit?.items).toEqual(original.items);
  });
});

describe('credit notes of parts of an invoice', () => {
  it.each<[string, Invoice, [CreditRequest['amounts'], number][], number[]]>([
    // 21 % of 10,07 is 2,11; of 5,03 it is 1,06, and 5,04 alone would give 1,06 again.
    [
      '10,07 at 21 %',
      payer([fixtureItem('a', '1', 1_007, 21)]),
      [
        [at21(503), -609],
        ['rest', -609],
      ],
      [-106, -105],
    ],
    // 21 % of 10,04 is 2,11; of 5,02 it is 1,05 twice.
    [
      '10,04 at 21 %',
      payer([fixtureItem('a', '1', 1_004, 21)]),
      [
        [at21(502), -607],
        ['rest', -608],
      ],
      [-105, -106],
    ],
    // 12 % of 0,12 is 0,01, and so is 12 % of each 0,05.
    [
      '0,12 at 12 %',
      payer([fixtureItem('a', '1', 12, 12)]),
      [
        [at12(5), -6],
        [at12(5), -5],
        ['rest', -2],
      ],
      [-1, 0, 0],
    ],
  ])('add up to the VAT of the invoice: %s', (_, original, steps, vatCents) => {
    const data = issued(original, steps);
    expect(creditsIn(data).map((credit) => invoiceTotals(credit).vatCents)).toEqual(vatCents);
    expect(remainingToCredit(original, data.invoices).totalCents).toBe(0);
  });

  it('have one row for a rate, and the last one a row for each rate left', () => {
    const data = issued(fixtureReverseCharge(), [
      [at21(100_000), -121_000],
      // 9 367,20 less 1 210,00.
      ['rest', -815_720],
    ]);
    const rows = creditsIn(data).map(({ items }) => items.map((item) => [item.id, item.unitPriceCents, item.vatRate]));
    expect(rows).toEqual([
      [['dobropis-21', 100_000, 21]],
      [
        ['dobropis-21', 512_000, 21],
        ['dobropis-12', 22_500, 12],
        ['dobropis-0', 9_000, 0],
        ['dobropis-pdp', 162_000, 'reverseCharge'],
      ],
    ]);
  });

  it('say on every row that the price is lower, the last one too', () => {
    const data = issued(payer([fixtureItem('a', '1', 1_007, 21)]), [
      [at21(503), -609],
      ['rest', -609],
    ]);
    expect(creditsIn(data).flatMap(({ items }) => items.map(({ description }) => description))).toEqual([
      'Snížení ceny podle faktury 2026-09-001',
      'Snížení ceny podle faktury 2026-09-001',
    ]);
  });

  it('leave the rounding of an import to the last one, as a rounding', () => {
    const original = payer([
      fixtureItem('Souhrn', '1', 99_960, 21, 'souhrn'),
      fixtureItem('Zaokrouhlení', '1', 48, 0, 'zaokrouhleni'),
    ]);
    const data = issued(original, [
      [at21(50_000), -60_500],
      // 499,60, VAT 209,92 less 105,00, and 0,48.
      ['rest', -60_500],
    ]);
    expect(creditsIn(data)[1]?.items).toMatchObject([
      { id: 'dobropis-21', unitPriceCents: 49_960 },
      { id: 'zaokrouhleni', description: 'Zaokrouhlení', unitPriceCents: 48, vatRate: 0 },
    ]);
    expect(remainingToCredit(original, data.invoices)).toEqual({ groups: [], roundingCents: 0, totalCents: 0 });
  });
});

describe('credit notes of an invoice with prices including VAT', () => {
  const figures = (data: AppData) =>
    creditsIn(data).map((credit) => {
      const { baseCents, vatCents, totalCents } = invoiceTotals(credit);
      return [baseCents, vatCents, totalCents];
    });

  it('take the whole invoice back to the haléř', () => {
    expect(figures(issued(fixtureWithVat(), [['rest', -10_000]]))).toEqual([[-8_264, -1_736, -10_000]]);
  });

  it('add up to its base and VAT when it is taken back in parts', () => {
    const original = fixtureWithVat();
    // 5,784… of VAT in each 33,33; 33,34 alone would hold 5,79, but 5,80 is left.
    const data = issued(original, [
      [at21(3_333), -3_333],
      [at21(3_333), -3_333],
      ['rest', -3_334],
    ]);
    expect(figures(data)).toEqual([
      [-2_755, -578, -3_333],
      [-2_755, -578, -3_333],
      [-2_754, -580, -3_334],
    ]);
    expect(creditsIn(data)[2]?.creditOf?.vatCents).toEqual({ 21: 580 });
    expect(remainingToCredit(original, data.invoices)).toEqual({ groups: [], roundingCents: 0, totalCents: 0 });
  });

  it('never leave a negative base behind', () => {
    // 0,10 holds 0,02 of VAT (0,0174) and 0,08 of base. Each 0,02 holds none (0,0035), so four of them use the base up
    // and the 0,01 after them can only be VAT.
    const original = fixtureWithVat({ items: [fixtureItem('a', '1', 10, 21)] });
    const two: [CreditRequest['amounts'], number] = [at21(2), -2];
    const data = issued(original, [two, two, two, two, [at21(1), -1]]);
    expect(remainingToCredit(original, data.invoices).groups).toEqual([
      { treatment: 21, baseCents: 0, vatCents: 1, enteredCents: 1 },
    ]);
  });

  it('are refused above the price with VAT, which the message names', () => {
    const data = dataWith(fixtureWithVat());
    const problem = findCreditProblem(data, request(data, { amounts: at21(10_001) }));
    expect(problem?.message.replace(/\s/g, ' ')).toBe('V sazbě 21 % jde snížit nejvýš o 100,00 Kč včetně DPH.');
  });
});

describe('findCreditProblem for an amount', () => {
  const partly = issued(payer([fixtureItem('a', '1', 1_007, 21)]), [[at21(503), -609]]);

  it.each<[string, AppData, CreditAmount[], string]>([
    ['above what is left by one haléř', partly, at21(505), 'V sazbě 21 % jde snížit nejvýš o 5,04 Kč bez DPH.'],
    ['at a rate the invoice does not have', partly, at12(1), 'V sazbě 12 % jde snížit nejvýš o 0,00 Kč bez DPH.'],
    ['of zero', partly, at21(0), 'Zadej, o kolik chceš fakturu snížit.'],
    ['below zero', partly, at21(-1), 'Zadej částku jako kladné číslo, třeba 500.'],
    ['that is no whole number of haléře', partly, at21(1.5), 'Zadej částku jako kladné číslo, třeba 500.'],
    [
      'of a non-payer above the price',
      dataWith(fixtureInvoice()),
      [{ treatment: 0, cents: 800_001 }],
      'Snížit jde nejvýš o 8 000,00 Kč.',
    ],
    [
      'of the reverse charge above its base, without naming a rate',
      dataWith(fixtureReverseCharge()),
      [{ treatment: 'reverseCharge', cents: 162_001 }],
      'U položek, u kterých daň odvádí zákazník, jde snížit nejvýš o 1 620,00 Kč.',
    ],
    [
      // 80,00 and its VAT are 96,80, while the invoice asks for 121,00 - 50,00.
      'that fits its rate but is more than the customer pays',
      dataWith(payer([fixtureItem('Práce', '1', 10_000, 21), fixtureItem('Vratka', '1', -5_000, 0)])),
      at21(8_000),
      'O tolik už fakturu snížit nejde. Zadej menší částku, nebo zruš všechno, co z ní zbývá.',
    ],
    [
      'of one row above the highest price the data can hold',
      dataWith(fixtureInvoice({ items: [fixtureItem('Most', '2', 100_000_000_000)] })),
      [{ treatment: 0, cents: 100_000_000_001 }],
      'V jedné sazbě jde najednou snížit nejvýš o 1 000 000 000,00 Kč. Zbytek sniž dalším dobropisem.',
    ],
  ])('refuses one %s', (_, data, amounts, message) => {
    const problem = findCreditProblem(data, request(data, { amounts }));
    expect(problem?.field).toBe('amount');
    expect(problem?.message.replace(/\s/g, ' ')).toBe(message);
  });

  it('speaks of money going back once the invoice is paid', () => {
    const data = dataWith(fixtureInvoice({ paid: true, paidAt: '2026-09-03' }));
    const message = (cents: number) =>
      findCreditProblem(data, request(data, { amounts: [{ treatment: 0, cents }] }))?.message.replace(/\s/g, ' ');
    expect(message(800_001)).toBe('Vrátit jde nejvýš 8 000,00 Kč.');
    expect(message(0)).toBe('Zadej, kolik chceš vrátit.');
  });

  it('refuses the rest when the VAT of earlier credit notes is so wrong that the data would not load again', () => {
    const original = payer([fixtureItem('a', '1', 10_000, 21)]);
    // 21 % of 30,00 is 6,30; twice 0,50 more leaves 7,40 for 40,00, which should have 8,40.
    const wrong = (number: string) =>
      fixtureCredit(
        original,
        { id: number, number, items: [fixtureItem('b', '1', 3_000, 21)] },
        { vatCents: { 21: 680 } },
      );
    const data = dataWith(original, wrong('D2027-001'), wrong('D2027-002'));
    expect(findCreditProblem(data, request(data))).toEqual({
      field: 'amount',
      message: 'DPH dřívějších dobropisů neodpovídá faktuře. Smaž je a vystav je znovu.',
    });
  });
});

describe('findCreditProblem', () => {
  const whole = (invoice: Invoice) => dataWith(invoice);

  it.each<[string, AppData, Partial<CreditRequest>, string, string]>([
    [
      'an invoice deleted meanwhile',
      whole(fixtureInvoice()),
      { originalId: 'smazana' },
      'original',
      'Původní faktura už',
    ],
    [
      'an invoice credited whole',
      issued(fixtureInvoice(), [['rest', -800_000]]),
      {},
      'original',
      'Na faktuře už nic nezbývá',
    ],
    [
      'an invoice with something to fix, saying what',
      whole(fixtureInvoice({ customer: { ...fixtureInvoice().customer, name: '' } })),
      {},
      'original',
      'Doplň název odběratele. Otevři fakturu přes Upravit, oprav to a ulož ji.',
    ],
    [
      'an invoice whose 0 % nobody confirmed',
      whole(payer([fixtureItem('a', '1', 100, 0, '1')])),
      {},
      'original',
      'není potvrzená sazba 0 %. Otevři fakturu přes Upravit',
    ],
    ['a blank reason', whole(fixtureInvoice()), { reason: '  ' }, 'reason', 'Napiš důvod'],
    ['a reason of 301 characters', whole(fixtureInvoice()), { reason: 'x'.repeat(301) }, 'reason', 'nejvýš 300 znaků'],
    ['a blank number', whole(fixtureInvoice()), { number: ' ' }, 'number', 'Doplň číslo dobropisu.'],
    ['a number of 301 characters', whole(fixtureInvoice()), { number: '1'.repeat(301) }, 'number', 'příliš dlouhé'],
    [
      'the number of an invoice',
      whole(fixtureInvoice()),
      { number: '2026-09-001 ' },
      'number',
      '2026-09-001 už existuje',
    ],
    [
      'an issue date that is not real',
      whole(fixtureInvoice()),
      { issueDate: '2027-02-30' },
      'issueDate',
      'platné datum',
    ],
    [
      'an issue date before the invoice',
      whole(fixtureInvoice()),
      { issueDate: '2026-09-01' },
      'issueDate',
      'dřívější datum než faktura (02. 09. 2026)',
    ],
    [
      'a blank correction day',
      whole(fixtureInvoice()),
      { correctionDate: '' },
      'correctionDate',
      'platné datum opravy',
    ],
    [
      'a correction before the DUZP',
      whole(fixtureDiscounted()),
      { correctionDate: '2026-09-01' },
      'correctionDate',
      'faktury (02. 09. 2026)',
    ],
    [
      "a payer's correction in the eighth year",
      whole(fixtureDiscounted({ issueDate: '2019-12-20', taxableSupplyDate: '2019-12-20' })),
      { correctionDate: '2027-01-01' },
      'correctionDate',
      'jen do konce roku 2026',
    ],
  ])('refuses %s', (_, data, overrides, field, message) => {
    const problem = findCreditProblem(data, request(data, overrides));
    expect(problem?.field).toBe(field);
    expect(problem?.message).toContain(message);
  });

  it.each<[string, Invoice, Partial<CreditRequest>]>([
    ['a reason of 300 characters', fixtureInvoice(), { reason: 'x'.repeat(300) }],
    [
      "a payer's correction on the last day of the seventh year",
      fixtureDiscounted({ issueDate: '2019-12-20', taxableSupplyDate: '2019-12-20' }),
      { correctionDate: '2026-12-31' },
    ],
    [
      "a non-payer's old invoice, which has no VAT to correct",
      fixtureInvoice({ issueDate: '2015-01-10', taxableSupplyDate: '2015-01-10' }),
      {},
    ],
  ])('allows %s', (_, invoice, overrides) => {
    const data = dataWith(invoice);
    expect(findCreditProblem(data, request(data, overrides))).toBeNull();
  });

  it('refuses a document over the limit of the data before it is issued', () => {
    const others = Array.from({ length: 9_999 }, (_, i) => fixtureInvoice({ id: `f${i}`, number: `F${i}` }));
    const full = dataWith(fixtureInvoice(), ...others);
    expect(findCreditProblem(full, request(full))).toEqual({
      field: 'original',
      message: 'Invoo pojme nejvýš 10 000 faktur. Stáhni si zálohu a starší faktury smaž.',
    });
    const withRoom = dataWith(fixtureInvoice(), ...others.slice(1));
    expect(findCreditProblem(withRoom, request(withRoom))).toBeNull();
  });

  it('refuses a credit note of a credit note', () => {
    const data = issued(fixtureInvoice(), [['rest', -800_000]]);
    expect(findCreditProblem(data, request(data, { originalId: 'd2027-001' }))).toEqual({
      field: 'original',
      message: 'K dobropisu nejde vystavit další dobropis. Vystav ho z faktury 2026-09-001.',
    });
  });

  it('refuses the 51st credit note of an invoice', () => {
    const original = fixtureInvoice();
    const credits = Array.from({ length: 50 }, (_, i) =>
      fixtureCredit(original, { id: `d${i}`, number: `D${i}`, items: [fixtureItem('Sleva', '1', 100)] }),
    );
    const allowed = dataWith(original, ...credits.slice(1));
    expect(findCreditProblem(allowed, request(allowed))).toBeNull();
    const full = dataWith(original, ...credits);
    expect(findCreditProblem(full, request(full))?.message).toContain('nejvýš 50 dobropisů');
  });
});
