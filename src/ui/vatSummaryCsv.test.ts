import { describe, expect, it } from 'vitest';
import type { Invoice } from '../domain/invoice';
import type { VatPeriod } from '../domain/vatPeriod';
import { vatSummary } from '../domain/vatSummary';
import { fixtureInvoice, fixtureItem, fixtureProfile, fixtureReverseCharge } from '../test/invoiceFixture';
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
            'Základ 0 %;Základ v přenesené daňové povinnosti;Základ celkem;DPH celkem;Nezapočtený základ;' +
            'Nezapočtená DPH;Důvod nezapočtení',
          `2026-10-31;"\t2026-09-001";${tail};6120;"1285,20";225;27;90;1620;8055;"1312,20";;;`,
          `;"\t2026-09-002";${tail};;;;;;;;;100;21;Bez DUZP`,
          `2026-10-05;"\t2026-09-003";${tail};;;;;;;;;200;24;Jiné IČO dodavatele`,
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
            'přiznání si ověř. Faktury bez IČO dodavatele počítáme jako tvoje."',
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
