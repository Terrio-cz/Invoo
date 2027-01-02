import { describe, expect, it } from 'vitest';
import type { Invoice } from '../domain/invoice';
import type { VatPeriod } from '../domain/vatPeriod';
import { vatSummary } from '../domain/vatSummary';
import {
  fixtureCredit,
  fixtureInvoice,
  fixtureItem,
  fixtureProfile,
  fixtureReverseCharge,
} from '../test/invoiceFixture';
import { accountantCsv } from './accountantExport';
import { vatSummaryCsv, vatSummaryFileName } from './vatSummaryCsv';

const OCTOBER: VatPeriod = { kind: 'month', year: 2026, month: 10 };
const profile = fixtureProfile({ vatPayer: true });

function csv(invoices: Invoice[]): string {
  return vatSummaryCsv(vatSummary(invoices, '00001121', OCTOBER), profile, true, '2026-11-05');
}

describe('vatSummaryCsv', () => {
  it('writes the invoices, the left-out ones in their own columns, and the figures of the screen', () => {
    const { supplier } = fixtureReverseCharge();
    const undated = fixtureReverseCharge({
      number: '2026-09-002',
      taxableSupplyDate: '',
      discount: undefined,
      items: [fixtureItem('Práce', '1', 10_000, 21)],
    });
    const other = fixtureReverseCharge({
      number: '2026-09-003',
      taxableSupplyDate: '2026-10-05',
      supplier: { ...supplier, party: { ...supplier.party, ico: '90000005' } },
      discount: undefined,
      items: [fixtureItem('Kniha', '1', 20_000, 12)],
    });
    const invoices = [fixtureReverseCharge({ taxableSupplyDate: '2026-10-31' }), undated, other];
    const tail = '2026-09-02;Odběratel Test a.s.;CZ90000005';
    expect(csv(invoices)).toBe(
      '\ufeff' +
        [
          'DUZP;Číslo faktury;Datum vystavení;Odběratel;DIČ odběratele;Základ 21 %;DPH 21 %;Základ 12 %;DPH 12 %;' +
            'Základ 0 %;Základ v přenesené daňové povinnosti;Základ celkem;DPH celkem;Zaokrouhlení;' +
            'Nezapočtený základ;Nezapočtená DPH;Důvod nezapočtení;Doklad;Opravuje fakturu',
          `2026-10-31;"\t2026-09-001";${tail};6120;"1285,20";225;27;90;1620;8055;"1312,20";;;;;Faktura;`,
          `;"\t2026-09-002";${tail};;;;;;;;;;100;21;Bez DUZP;Faktura;`,
          `2026-10-05;"\t2026-09-003";${tail};;;;;;;;;;200;24;Jiné IČO dodavatele;Faktura;`,
          '',
          'DPH z vystavených faktur za říjen 2026',
          'Od;2026-10-01',
          'Do;2026-10-31',
          'Stav k;2026-11-05',
          'Dodavatel;Ukázka s.r.o.',
          'IČO dodavatele;"\t00001121"',
          'Sazba 21 %;6120;"1285,20"',
          'Sazba 12 %;225;27',
          'Sazba 0 %;90;0',
          'Přenesená daňová povinnost (daň přizná odběratel);1620;',
          'Celkem;8055;"1312,20"',
          'Bez DUZP (nezapočteno);100;21',
          'Jiné IČO dodavatele (nezapočteno);200;24',
          'Poznámka;"Je to pomůcka, ne přiznání k DPH ani daňová rada. Sčítáme částky z faktur v Invoo vystavených ' +
            'jako plátce, podle DUZP (data zdanitelného plnění). Chybí tu přijaté faktury a odpočet, přijaté zálohy ' +
            'a všechno, co v Invoo nefakturuješ. U sazby 0 % Invoo neví, proč na faktuře daň není, správný řádek ' +
            'přiznání si ověř. Faktury bez IČO dodavatele počítáme jako tvoje. Faktury z Fakturoidu s odečtenou zálohou počítáme celé, DPH ze zálohy si ověř, ať ji nepřiznáš dvakrát."',
          '',
        ].join('\r\n'),
    );
  });

  it.each([
    ['the details are not saved', '00001121', false, 'V Nastavení nemáš uložené údaje'],
    ['there is no own IČO', '', true, 'V Nastavení nemáš vyplněné IČO'],
  ])('carries the warning of the screen when %s', (_, ico, saved, warning) => {
    const file = vatSummaryCsv(vatSummary([], ico, OCTOBER), profile, saved, '2026-11-05');
    expect(file).toContain(`\r\nUpozornění;"${warning}`);
  });

  describe('with the rounding of an imported invoice', () => {
    // 1 000,00 at 21 % with 210,00 of VAT and a rounding of 0,48 down or up.
    const imported = (number: string, roundingCents: number, overrides: Partial<Invoice> = {}) =>
      fixtureReverseCharge({
        id: number,
        number,
        taxableSupplyDate: '2026-10-05',
        discount: undefined,
        items: [
          fixtureItem('Vývoj webu', '1', 100_000, 21, 'souhrn'),
          fixtureItem('Zaokrouhlení', '1', roundingCents, 0, 'zaokrouhleni'),
        ],
        ...overrides,
      });
    const tail = '2026-09-02;Odběratel Test a.s.;CZ90000005';

    it('gives it its own column, the bases without it and the sentence of the screen', () => {
      const lines = csv([imported('1', -48), imported('2', -48, { taxableSupplyDate: '' })]).split('\r\n');
      expect(lines.slice(1, 3)).toEqual([
        `2026-10-05;1;${tail};1000;210;;;;;1000;210;"-0,48";;;;Faktura;`,
        `;2;${tail};;;;;;;;;;1000;210;Bez DUZP;Faktura;`,
      ]);
      expect(lines.slice(10, 14)).toEqual([
        'Sazba 21 %;1000;210',
        'Celkem;1000;210',
        '"Zaokrouhlení z Fakturoidu (-0,48\u00a0Kč) není plnění, do základu ho nepočítáme."',
        'Bez DUZP (nezapočteno);1000;210',
      ]);
    });

    it('writes each rounding but no sentence when they cancel out', () => {
      const file = csv([imported('1', -48), imported('2', 48)]);
      expect(file).toContain(';2000;420\r\n');
      expect(file).toContain(';1000;210;"-0,48";;;;Faktura;\r\n');
      expect(file).toContain(';1000;210;"0,48";;;;Faktura;\r\n');
      expect(file).not.toContain('Zaokrouhlení z Fakturoidu');
      expect(file).not.toContain('Sazba 0 %');
    });

    it('gives the bases and the rounding of the accountant export, invoice by invoice', () => {
      const withSupply = imported('2', 48);
      withSupply.items.push(fixtureItem('Poštovné', '1', 20_000, 0));
      const invoices = [
        imported('1', -48),
        withSupply,
        imported('3', 48, { discount: { kind: 'amount', cents: 10_000 } }),
        fixtureReverseCharge({ id: '4', number: '4', taxableSupplyDate: '2026-10-05' }),
      ];
      const cells = (file: string) =>
        file
          .split('\r\n')
          .slice(1, 1 + invoices.length)
          .map((line) => line.split(';'));
      // From "Základ 21 %" to the base under the reverse charge, then "Zaokrouhlení".
      const ours = cells(csv(invoices)).map((row) => [row[1], ...row.slice(5, 11), row[13]]);
      const theirs = cells(accountantCsv(invoices, new Map(), '2026-11-05')).map((row) => [
        row[0],
        ...row.slice(7, 13),
        row[14],
      ]);
      expect(ours).toEqual(theirs);
      expect(ours[0]).toEqual(['1', '1000', '210', '', '', '', '', '"-0,48"']);
      expect(ours[1]).toEqual(['2', '1000', '210', '', '', '200', '', '"0,48"']);
    });
  });

  it('states the number of own non-payer invoices', () => {
    expect(csv([fixtureInvoice({ issueDate: '2026-10-05' })])).toContain(
      '\r\n"Faktury vystavené jako neplátce DPH se nepočítají, v tomhle období podle data vystavení: 1 faktura."\r\n',
    );
  });

  it('writes a customer name that starts like a formula as text', () => {
    const invoice = fixtureInvoice({
      taxableSupplyDate: '2026-10-05',
      supplier: fixtureReverseCharge().supplier,
      customer: { ...fixtureInvoice().customer, name: '=1+1' },
    });
    expect(csv([invoice])).toContain(";'=1+1;");
  });

  it('names the file by the month or the quarter', () => {
    expect(vatSummaryFileName(OCTOBER)).toBe('invoo-dph-2026-10.csv');
    expect(vatSummaryFileName({ kind: 'quarter', year: 2026, quarter: 4 })).toBe('invoo-dph-2026-Q4.csv');
  });
});

describe('vatSummaryCsv with a credit note', () => {
  it('lists it in the month it was sent, with its negative amounts and the sentence on when it counts', () => {
    const invoice = fixtureReverseCharge({ taxableSupplyDate: '2026-12-01', discount: undefined });
    const credit = fixtureCredit(invoice, {
      taxableSupplyDate: '2026-12-30',
      issueDate: '2026-12-30',
      sentAt: '2027-02-02',
    });
    const summary = vatSummary([invoice, credit], '00001121', { kind: 'month', year: 2027, month: 2 });
    const lines = vatSummaryCsv(summary, null, true, '2027-03-01').split('\r\n');
    expect(lines[1]).toMatch(/^2027-02-02;.*;Dobropis;"\t2026-09-001"$/);
    expect(lines[1]).toContain(';-6800;-1428;');
    expect(lines.join('\n')).toContain('Dobropis se počítá podle dne opravy.');
    const december = vatSummary([invoice, credit], '00001121', { kind: 'month', year: 2026, month: 12 });
    expect(vatSummaryCsv(december, null, true, '2027-03-01')).not.toContain('Dobropis');
  });
});
