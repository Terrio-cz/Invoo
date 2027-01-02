import { describe, expect, it } from 'vitest';
import { incomeSummary } from '../domain/incomeSummary';
import { fixtureDiscounted, fixtureInvoice, fixtureItem, fixtureProfile } from '../test/invoiceFixture';
import { incomeSummaryCsv } from './incomeSummaryCsv';

const NOTE =
  '"Je to odhad, ne daňová rada. Počítají se jen faktury z Invoo označené jako zaplacené, podle data úhrady. To je ' +
  'den označení, pokud ho nikdo neopravil: hlavně kolem Nového roku ho porovnej se dnem, kdy peníze přišly. Fakturu ' +
  'zaplacenou hotově a označenou už počítáme, nepřičítej ji znovu; částečně zaplacená se po označení počítá celá ' +
  'k jednomu datu. Chybí tu přijaté zálohy a příjmy, které v Invoo nefakturuješ. U faktur plátce DPH se počítá ' +
  'částka bez DPH, u neplátce celá. Faktury bez IČO dodavatele se počítají jako tvoje. Paušál je jen pro fyzické ' +
  'osoby, tady jednou sazbou z celého příjmu; při různých sazbách rozděl příjmy zvlášť. Odhad základu daně je jen ' +
  'dílčí základ daně ze samostatné činnosti (§ 7), před odpočty. Zvolený způsob uplatnění výdajů nejde zpětně ' +
  'změnit. Zdroj pro datum přijetí a paušál: § 5 odst. 1 a § 7 odst. 7 a 8 zákona č. 586/1992 Sb."';

const TODAY = '2027-02-15';

describe('incomeSummaryCsv', () => {
  it('writes the counted and the left out invoices and the figures of the year', () => {
    const invoices = [
      fixtureInvoice({ paid: true, paidAt: '2026-03-01' }),
      fixtureDiscounted({ id: 'b', number: '2026-09-002', paid: true, paidAt: '2026-10-01' }),
      fixtureInvoice({ id: 'c', number: '2026-09-003', paid: true }),
    ];
    expect(incomeSummaryCsv(incomeSummary(invoices, '00001121', 2026), 60, fixtureProfile(), true, TODAY)).toBe(
      '\ufeffZaplaceno dne;Číslo faktury;Datum vystavení;Odběratel;IČO odběratele;Dodavatel plátce DPH;' +
        'Částka na faktuře;Započtený příjem;Nezapočtená částka;Důvod nezapočtení;Doklad;Opravuje fakturu\r\n' +
        '2026-03-01;"\t2026-09-001";2026-09-02;Odběratel Test a.s.;;ne;8000;8000;;;Faktura;\r\n' +
        '2026-10-01;"\t2026-09-002";2026-09-02;Odběratel Test a.s.;;ano;"7657,20";6345;;;Faktura;\r\n' +
        ';"\t2026-09-003";2026-09-02;Odběratel Test a.s.;;ne;8000;;8000;Bez data úhrady;Faktura;\r\n' +
        '\r\n' +
        'Rok;2026\r\n' +
        'Stav k;2027-02-15\r\n' +
        'Dodavatel;Ukázka s.r.o.\r\n' +
        'IČO dodavatele;"\t00001121"\r\n' +
        'Příjmy celkem;14345\r\n' +
        'Výdaje paušálem 60 %: ostatní živnosti;8607\r\n' +
        'Strop výdajů;1200000\r\n' +
        'Odhad základu daně;5738\r\n' +
        'Zaplaceno bez data úhrady (nezapočteno);8000\r\n' +
        `Poznámka;${NOTE}\r\n`,
    );
  });

  it('gives no estimate for a year without verified caps', () => {
    const csv = incomeSummaryCsv(incomeSummary([], '00001121', 2022), 60, fixtureProfile(), true, TODAY);
    expect(csv).toContain(
      'Výdaje paušálem 60 %: ostatní živnosti;"neznámé, stropy pro rok 2022 Invoo nemá ověřené"\r\nPoznámka;',
    );
  });

  it('says that every supplier is counted when the settings have no IČO', () => {
    const csv = incomeSummaryCsv(incomeSummary([], '  ', 2026), 60, null, true, TODAY);
    expect(csv).toContain(
      'Upozornění;"V Nastavení nemáš vyplněné IČO, proto se počítají faktury všech dodavatelů."\r\nPříjmy celkem;0',
    );
  });

  it('gives no such warning when the settings have an IČO', () => {
    const csv = incomeSummaryCsv(incomeSummary([], '00001121', 2026), 60, fixtureProfile(), true, TODAY);
    expect(csv).not.toContain('Upozornění');
  });

  it('explains the zero lump sum of a negative income', () => {
    const credit = fixtureInvoice({
      paid: true,
      paidAt: '2026-04-01',
      items: [fixtureItem('Dobropis', '1', -200_000)],
    });
    const csv = incomeSummaryCsv(incomeSummary([credit], '00001121', 2026), 60, fixtureProfile(), true, TODAY);
    expect(csv).toContain('Upozornění;"Vrácené platby převýšily příjmy, paušál je proto 0 Kč."\r\n');
  });

  it('lists an invoice of another IČO outside the counted column, with its total', () => {
    const { supplier } = fixtureInvoice();
    const foreign = fixtureInvoice({
      paid: true,
      paidAt: '2026-03-01',
      supplier: { ...supplier, party: { ...supplier.party, ico: '90000005' } },
    });
    const csv = incomeSummaryCsv(incomeSummary([foreign], '00001121', 2026), 60, fixtureProfile(), true, TODAY);
    expect(csv).toContain(';ne;8000;;8000;Jiné IČO dodavatele;Faktura;\r\n');
    expect(csv).toContain('Jiné IČO dodavatele (nezapočteno);8000\r\n');
  });

  it('writes no IČO row for an IČO of spaces only', () => {
    const profile = fixtureProfile({ party: { ...fixtureProfile().party, ico: '   ' } });
    const csv = incomeSummaryCsv(incomeSummary([], '   ', 2026), 60, profile, true, TODAY);
    expect(csv).not.toContain('IČO dodavatele;');
  });

  const UNSAVED = 'V Nastavení nemáš uložené údaje, za tvoje proto bereme IČO dodavatele z nejnovější faktury.';

  it('says that the IČO comes from the newest invoice when no details are saved', () => {
    const csv = incomeSummaryCsv(incomeSummary([], '00001121', 2026), 60, fixtureProfile(), false, TODAY);
    expect(csv).toContain(`Upozornění;"${UNSAVED}"\r\n`);
  });

  it.each([
    ['the details are saved', '00001121', true],
    ['there is no IČO to take', '', false],
  ])('says nothing about the newest invoice when %s', (_, ico, saved) => {
    const csv = incomeSummaryCsv(incomeSummary([], ico, 2026), 60, fixtureProfile(), saved, TODAY);
    expect(csv).not.toContain(UNSAVED);
  });
});
