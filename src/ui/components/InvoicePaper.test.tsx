import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../domain/invoice';
import { TEMPLATES } from '../../domain/invoiceAppearance';
import {
  fixtureCredit,
  fixtureDiscounted,
  fixtureInvoice,
  fixtureItem,
  fixtureReverseCharge,
  fixtureWithVat,
} from '../../test/invoiceFixture';
import { InvoicePaper } from './InvoicePaper';

/** The printed text, tags as "|", no-break spaces as plain ones. */
const textOf = (invoice: Invoice) =>
  renderToStaticMarkup(<InvoicePaper invoice={invoice} logo={null} />)
    .replace(/(<[^>]*>)+/g, '|')
    .replace(/\u00a0/g, ' ');

const payer = () => ({ ...fixtureInvoice().supplier, vatPayer: true });

/** What print keeps of the paper: no `screen-only` element (none nests one of its own tag), tags removed. */
const printedText = (invoice: Invoice) =>
  renderToStaticMarkup(<InvoicePaper invoice={invoice} logo={null} />)
    .replace(/<(\w+) class="[^"]*screen-only[^"]*">.*?<\/\1>/g, '')
    .replace(/<[^>]*>/g, '')
    .replace(/\u00a0/g, ' ');

/** An invoice paid by transfer without the QR block, so the paper prints its payment line. */
const transfer = (bankAccount: string, variableSymbol: string) =>
  fixtureInvoice({
    supplier: { ...fixtureInvoice().supplier, bankAccount },
    variableSymbol,
    showQr: false,
  });

describe('InvoicePaper', () => {
  it.each([
    ['non-payer', fixtureInvoice(), '|Položka|Množství|Cena za j.|Celkem|Vývoj|'],
    ['payer', fixtureInvoice({ supplier: payer() }), '|Položka|Množství|Cena bez DPH|DPH|Základ|Vývoj|'],
  ])('prints no trace of discounts on a %s invoice without them', (_who, invoice, head) => {
    const text = textOf(invoice);
    expect(text).toContain(head);
    expect(text).not.toContain('Sleva');
    expect(text).not.toContain('Součet položek');
  });

  it('prints item discounts in a column and the invoice discount above the total', () => {
    const text = textOf(fixtureDiscounted());
    expect(text).toContain('|Cena bez DPH|DPH|Sleva|Základ|');
    expect(text).toContain('|21 %|15 %|6 800,00 Kč|');
    expect(text).toContain('|12 %|50,50 Kč|250,00 Kč|');
    expect(text).toContain('|Součet položek bez DPH|7 050,00 Kč|Sleva 10 %|-705,00 Kč|');
    expect(text).toContain('|Celkem k úhradě|7 657,20 Kč|');
  });

  it('prints the unit price without VAT beside the agreed line and the VAT taken out of it', () => {
    const text = textOf(fixtureWithVat());
    expect(text).toContain('|Cena bez DPH|DPH|Celkem s DPH|Kniha|1 |ks|82,64 Kč|21 %|100,00 Kč|');
    expect(text).toContain('|21 %|82,64 Kč|17,36 Kč|Celkem|82,64 Kč|17,36 Kč|Celkem k úhradě|100,00 Kč|');
  });

  // 33,34 is the last part of 100,00 after 33,33 twice: it holds 5,79 of VAT, but 5,80 is left to take back.
  it('prints the base of the last partial credit note as its unit price', () => {
    const items = [fixtureItem('Snížení ceny', '1', 3_334, 21)];
    const text = textOf(fixtureCredit(fixtureWithVat(), { items }, { vatCents: { 21: 580 } }));
    expect(text).toMatch(/\|27,54 Kč\|21 %\|-33,34 Kč\|/);
    expect(text).toContain('|21 %|-27,54 Kč|-5,80 Kč|');
  });

  it('says that discounts in Kč and the sum of the lines include VAT where the prices do', () => {
    const text = textOf(fixtureDiscounted({ pricesWithVat: true }));
    expect(text).toContain('|Cena bez DPH|DPH|Sleva s DPH|Celkem s DPH|');
    expect(text).toContain('|Součet položek s DPH|7 050,00 Kč|');
  });

  it('does not say that the lines include VAT when one is under the reverse charge', () => {
    const text = textOf(fixtureReverseCharge({ pricesWithVat: true }));
    expect(text).toContain('|Cena bez DPH|DPH|Sleva|Celkem|');
    expect(text).toContain('|Součet položek|8 950,00 Kč|');
  });

  it('prints an invoice under the reverse charge alone as without the choice', () => {
    const items = [fixtureItem('Montáž', '4', 50_000, 'reverseCharge')];
    expect(textOf(fixtureWithVat({ items }))).toContain('|Cena bez DPH|DPH|Základ|Montáž|4 |ks|500,00 Kč|PDP|');
  });

  it.each(TEMPLATES)('prints the reverse charge apart from 0 % with the mandatory text: $id', ({ id }) => {
    const { appearance } = fixtureInvoice();
    const text = textOf(fixtureReverseCharge({ appearance: { ...appearance, template: id } }));
    expect(text).toContain('|PDP|10 %|1 800,00 Kč|');
    expect(text).toContain('|0 %|90,00 Kč|0,00 Kč|');
    expect(text).toContain('|Daň odvede zákazník (PDP)|1 620,00 Kč|Celkem|8 055,00 Kč|1 312,20 Kč|');
  });

  it('states no VAT amount, not even a zero one, under the reverse charge alone', () => {
    const items = [fixtureItem('Montáž', '4', 50_000, 'reverseCharge')];
    const text = textOf(fixtureInvoice({ supplier: payer(), items }));
    expect(text).toContain('|Daň odvede zákazník (PDP)|2 000,00 Kč|Celkem|2 000,00 Kč|Celkem k úhradě|2 000,00 Kč|');
    expect(text).not.toContain('|0,00 Kč|');
  });

  it.each([
    ['a payer without a marked item', fixtureDiscounted()],
    ['a non-payer with one', fixtureReverseCharge({ supplier: fixtureInvoice().supplier })],
  ])('prints no trace of the reverse charge for %s', (_who, invoice) => {
    const text = textOf(invoice);
    expect(text).not.toContain('PDP');
    expect(text).not.toContain('Daň odvede');
  });

  it('prints no discount column when only the whole invoice has a discount', () => {
    const text = textOf(fixtureInvoice({ discount: { kind: 'amount', cents: 50_000 } }));
    expect(text).toContain('|Cena za j.|Celkem|');
    expect(text).toContain('|Součet položek|8 000,00 Kč|Sleva|-500,00 Kč|');
  });

  it('prints the account and the variable symbol in the header and the payment line', () => {
    const text = printedText(transfer('19-2000145399/0800', '202609001'));
    expect(text).toContain('Účet 19-2000145399/0800, variabilní symbol 202609001');
    expect(text).toContain('Variabilní symbol202609001Účet19-2000145399/0800');
  });

  it('prints only the variable symbol when there is no account', () => {
    const text = printedText(transfer('', '202609001'));
    expect(text).toContain('variabilní symbol 202609001');
    expect(text).not.toContain('Účet');
    expect(text).not.toContain(', variabilní');
  });

  it('prints only the account when there is no variable symbol', () => {
    const text = printedText(transfer('19-2000145399/0800', ''));
    expect(text).toContain('Účet 19-2000145399/0800');
    expect(text).not.toContain('ariabilní symbol');
    expect(text).not.toContain('0800,');
  });

  it.each(['', '   '])('prints neither label when both values are missing, account "%s"', (account) => {
    const text = printedText(transfer(account, ''));
    expect(text).toContain('Převodem');
    expect(text).not.toContain('Účet');
    expect(text).not.toContain('ariabilní symbol');
  });

  it('prints no empty variable symbol cell next to the QR payment', () => {
    const text = printedText(fixtureInvoice({ variableSymbol: '' }));
    expect(text).toContain('QR platba');
    expect(text).not.toContain('ariabilní symbol');
  });

  it.each([
    ['issueDate', 'Vystaveno'],
    ['taxableSupplyDate', 'DUZP'],
    ['dueDate', 'Splatnost'],
  ] as const)('prints no bare header label for an empty %s', (field, label) => {
    // The brand footer says "Vystaveno v Invoo".
    const appearance = { ...fixtureInvoice().appearance, brandFooter: false };
    const invoice = fixtureInvoice({ supplier: payer(), appearance, [field]: '' });
    expect(printedText(invoice)).not.toContain(label);
    expect(textOf(invoice)).toContain(`|${label}|…|`);
  });

  it('prints no payment method of only whitespace next to the QR payment', () => {
    const text = printedText(fixtureInvoice({ paymentMethod: '   ' }));
    expect(text).toContain('QR platba');
    expect(text).not.toContain('Způsob úhrady');
  });

  it('heads the payment line as a transfer for a payment method of only whitespace', () => {
    const invoice = { ...transfer('19-2000145399/0800', '202609001'), paymentMethod: '   ' };
    expect(printedText(invoice)).toContain('Platba převodemÚčet 19-2000145399/0800');
  });

  it('prints the unit after the quantity', () => {
    const markup = renderToStaticMarkup(<InvoicePaper invoice={fixtureInvoice()} logo={null} />);
    expect(markup).toContain('<td class="num">10 <span class="paper__unit">ks</span></td>');
  });

  it.each(['', '   '])('ends the quantity cell with the quantity for a unit "%s"', (unit) => {
    const items = [{ ...fixtureItem('Vývoj', '10', 80_000), unit }];
    const markup = renderToStaticMarkup(<InvoicePaper invoice={fixtureInvoice({ items })} logo={null} />);
    expect(markup).toContain('<td class="num">10</td>');
    expect(markup).not.toContain('paper__unit');
  });

  it.each([
    ['supplier', 'ico', 'IČO'],
    ['supplier', 'dic', 'DIČ'],
    ['customer', 'ico', 'IČO'],
    ['customer', 'dic', 'DIČ'],
  ] as const)('prints no bare label for the %s %s of only whitespace', (who, field, label) => {
    const base = fixtureReverseCharge();
    const parties = { supplier: { ...base.supplier.party }, customer: { ...base.customer, ico: '00001121' } };
    parties[who][field] = '   ';
    const invoice = { ...base, supplier: { ...base.supplier, party: parties.supplier }, customer: parties.customer };
    const text = textOf(invoice);
    expect(text).not.toMatch(new RegExp(`\\|${label} *\\|`));
    // The other party keeps its own.
    expect(text.split(`|${label} `)).toHaveLength(2);
  });

  it('prints an IČO and a DIČ without the spaces around them', () => {
    const base = fixtureReverseCharge();
    const supplier = { ...base.supplier, party: { ...base.supplier.party, ico: ' 00001121 ', dic: ' CZ00001121 ' } };
    const customer = { ...base.customer, ico: ' 00001121 ', dic: ' CZ90000005 ' };
    const text = textOf({ ...base, supplier, customer });
    expect(text).toContain('|IČO 00001121|DIČ CZ00001121|');
    expect(text).toContain('|IČO 00001121|DIČ CZ90000005|');
  });

  it('prints no bare label for a number of only whitespace', () => {
    const invoice = fixtureInvoice({ number: '   ' });
    expect(printedText(invoice)).not.toContain('Číslo dokladu');
    expect(textOf(invoice)).toContain('|Číslo dokladu|…|');
  });

  it('prints no empty paragraph for a note of only whitespace', () => {
    const markup = renderToStaticMarkup(<InvoicePaper invoice={fixtureInvoice({ note: ' \n ' })} logo={null} />);
    expect(markup).not.toContain('paper__note');
  });

  it('keeps the screen hints for a supplier name and an item description of only whitespace', () => {
    const { supplier } = fixtureInvoice();
    const invoice = fixtureInvoice({
      supplier: { ...supplier, party: { ...supplier.party, name: '   ' } },
      items: [fixtureItem('   ', '10', 80_000)],
    });
    const text = textOf(invoice);
    expect(text).toContain('|Dodavatel|Doplň své údaje v nastavení|');
    expect(text).toContain('|Položka bez názvu|');
  });

  it('keeps the placeholders of the missing values on screen', () => {
    const markup = renderToStaticMarkup(<InvoicePaper invoice={transfer('', '')} logo={null} />);
    expect(markup.replace(/<[^>]*>/g, '')).toContain('Účet …, variabilní symbol …');
  });
});

// A credit note stores what it takes back as positive lines; the paper must show it as money going away.
describe('InvoicePaper of a credit note', () => {
  /** All the text of the paper, without the tags, so a cell next to a cell reads as "a|b". */
  const creditText = (credit: Invoice) => textOf(credit);

  it('shows quantities, line amounts and totals negative, prices and percentages positive', () => {
    const text = creditText(fixtureCredit(fixtureDiscounted()));
    expect(text).toContain('|Dobropis|');
    expect(text).toContain('|Opravný daňový doklad|');
    expect(text).toContain('|-10 |ks|800,00 Kč|21 %|15 %|-6 800,00 Kč|');
    expect(text).toContain('|-2 |ks|150,25 Kč|12 %|50,50 Kč|-250,00 Kč|');
    expect(text).toContain('|Součet položek bez DPH|-7 050,00 Kč|Sleva 10 %|705,00 Kč|');
    expect(text).toContain('|Celkem|-7 657,20 Kč|');
  });

  it('names the invoice and the reason and asks for no payment', () => {
    const text = creditText(fixtureCredit(fixtureDiscounted()));
    expect(text).toContain('|Datum opravy|05. 01. 2027|K faktuře|2026-09-001|Faktura ze dne|02. 09. 2026|');
    expect(text).toContain('|Důvod opravy|Zrušení faktury|');
    expect(text).toContain('|O 7 657,20 Kč se snižuje částka k úhradě faktury 2026-09-001.|');
    for (const absent of ['QR', 'Splatnost', 'k úhradě|', 'Variabilní', 'IBAN', 'Účet']) {
      expect(text).not.toContain(absent);
    }
  });

  it('keeps the reverse charge apart from 0 % and never writes a negative zero', () => {
    const text = creditText(fixtureCredit(fixtureReverseCharge()));
    expect(text).toContain('|Daň odvede zákazník (PDP)|-1 620,00 Kč|Celkem|-8 055,00 Kč|-1 312,20 Kč|');
    expect(text).toContain('|0 %|-90,00 Kč|0,00 Kč|');
    expect(text).not.toContain('-0,00');
  });

  it('says nothing about VAT for a non-payer but that they are not one', () => {
    const text = creditText(fixtureCredit(fixtureInvoice()));
    expect(text.match(/DPH/g)).toEqual(['DPH']);
    expect(text).toContain('|Neplátce DPH|');
    expect(text).not.toContain('Datum opravy');
  });

  it('says the money goes back for a refund and stamps it only once it went', () => {
    const invoice = fixtureInvoice({ paid: true, paidAt: '2026-09-03' });
    const waiting = creditText(fixtureCredit(invoice));
    expect(waiting).toContain('|Částka 8 000,00 Kč bude vrácena.|');
    expect(waiting).not.toContain('Vráceno');
    expect(creditText(fixtureCredit(invoice, { paid: true, paidAt: '2026-09-10' }))).toContain(
      '|Vráceno 10. 09. 2026|',
    );
  });

  it('puts no stamp on a credit note that is only settled with its paid invoice', () => {
    const credit = fixtureCredit(fixtureInvoice(), { paid: true, paidAt: '2026-09-10' });
    expect(creditText(credit)).not.toMatch(/Zaplaceno|Vráceno/);
  });
});
