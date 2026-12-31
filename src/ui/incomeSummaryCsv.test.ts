import { describe, expect, it } from 'vitest';
import { incomeSummary } from '../domain/incomeSummary';
import { fixtureDiscounted, fixtureInvoice } from '../test/invoiceFixture';
import { incomeSummaryCsv } from './incomeSummaryCsv';

const NOTE =
  '"Je to odhad, ne daňová rada. Počítají se jen faktury z Invoo označené jako zaplacené, podle data úhrady. To je ' +
  'den, kdy byla faktura označená, pokud ho nikdo neopravil: hlavně kolem Nového roku zkontroluj, že sedí se dnem, ' +
  'kdy peníze přišly. Chybí tu všechno mimo Invoo: přijaté zálohy, hotovost, částečné úhrady i jiné příjmy ze ' +
  'samostatné činnosti. U faktur plátce DPH se počítá částka bez DPH, u neplátce celá. Faktury bez IČO dodavatele se ' +
  'počítají jako tvoje. Paušál je jen pro fyzické osoby a počítá se tu jednou sazbou z celého příjmu; máš-li ' +
  'činnosti s různými sazbami, rozděl příjmy zvlášť. Odhad základu daně je jen dílčí základ daně ze samostatné ' +
  'činnosti (§ 7), před odpočty. Zvolený způsob uplatnění výdajů nejde zpětně změnit. Zdroj: § 5 odst. 1 a § 7 ' +
  'odst. 7 a 8 zákona č. 586/1992 Sb."';

describe('incomeSummaryCsv', () => {
  it('writes the counted and the left out invoices and the figures of the year', () => {
    const invoices = [
      fixtureInvoice({ paid: true, paidAt: '2026-03-01' }),
      fixtureDiscounted({ id: 'b', number: '2026-09-002', paid: true, paidAt: '2026-10-01' }),
      fixtureInvoice({ id: 'c', number: '2026-09-003', paid: true }),
    ];
    expect(incomeSummaryCsv(incomeSummary(invoices, '00001121', 2026), 60)).toBe(
      '\ufeffZaplaceno dne;Číslo faktury;Datum vystavení;Odběratel;IČO odběratele;Dodavatel plátce DPH;' +
        'Částka na faktuře;Započtený příjem;Nezapočtená částka;Důvod nezapočtení\r\n' +
        '2026-03-01;"\t2026-09-001";2026-09-02;Odběratel Test a.s.;;ne;8000;8000;;\r\n' +
        '2026-10-01;"\t2026-09-002";2026-09-02;Odběratel Test a.s.;;ano;"7657,20";6345;;\r\n' +
        ';"\t2026-09-003";2026-09-02;Odběratel Test a.s.;;ne;8000;;8000;Bez data úhrady\r\n' +
        '\r\n' +
        'Rok;2026\r\n' +
        'Příjmy celkem;14345\r\n' +
        'Výdaje paušálem 60 %;8607\r\n' +
        'Strop výdajů;1200000\r\n' +
        'Odhad základu daně;5738\r\n' +
        'Zaplaceno bez data úhrady (nezapočteno);8000\r\n' +
        `Poznámka;${NOTE}\r\n`,
    );
  });

  it('gives no estimate for a year without verified caps', () => {
    const csv = incomeSummaryCsv(incomeSummary([], '', 2022), 60);
    expect(csv).toContain('Výdaje paušálem 60 %;"neznámé, stropy pro rok 2022 Invoo nemá ověřené"\r\nPoznámka;');
  });
});
