import { describe, expect, it } from 'vitest';
import type { Invoice } from '../domain/invoice';
import {
  fixtureCredit,
  fixtureDiscounted,
  fixtureInvoice,
  fixtureItem,
  fixtureReverseCharge,
} from '../test/invoiceFixture';
import { paymentReminder } from './paymentReminder';

const TODAY = '2026-09-20';
const { supplier } = fixtureInvoice();

const bodyOf = (overrides: Partial<Invoice>) => paymentReminder(fixtureInvoice(overrides), TODAY, [])?.body;

describe('paymentReminder', () => {
  it('asks for nothing once credit notes cancel the invoice', () => {
    const invoice = fixtureInvoice();
    expect(paymentReminder(invoice, TODAY, [fixtureCredit(invoice)])).toBeNull();
  });

  it('names the number, amount, due date, account and variable symbol in plain Czech', () => {
    expect(paymentReminder(fixtureInvoice(), TODAY, [])).toEqual({
      subject: 'Připomínka platby: faktura 2026-09-001',
      body: `Dobrý den,

dovoluji si Vám připomenout fakturu 2026-09-001, u které podle mé evidence zatím chybí úhrada.

Částka: 8 000,00 Kč
Datum splatnosti: 16. 09. 2026
Účet: 19-2000145399/0800
Variabilní symbol: 202609001

Pokud platba mezitím odešla, považujte prosím tuto zprávu za bezpředmětnou. V opačném případě prosím o úhradu v nejbližších dnech.

Děkuji a přeji hezký den
Ukázka s.r.o.`,
    });
  });

  it('asks a VAT payer’s customer for the amount with VAT', () => {
    const body = bodyOf({
      supplier: { ...supplier, vatPayer: true },
      items: [fixtureItem('Vývoj', '1', 100_000, 21)],
    });
    expect(body).toContain('\nČástka: 1 210,00 Kč\n');
  });

  it('asks for the amount after every discount', () => {
    expect(paymentReminder(fixtureDiscounted(), TODAY, [])?.body).toContain('\nČástka: 7 657,20 Kč\n');
  });

  it('asks for a reverse charge item without VAT', () => {
    expect(paymentReminder(fixtureReverseCharge(), TODAY, [])?.body).toContain('\nČástka: 9 367,20 Kč\n');
  });

  it.each<[string, Partial<Invoice>]>([
    ['due today', { dueDate: TODAY }],
    ['paid', { paid: true, paidAt: '2026-09-18' }],
    ['without a due date', { dueDate: '' }],
    ['for nothing', { items: [fixtureItem('Vývoj', '1', 0)] }],
    ['with a negative total', { items: [fixtureItem('Dobropis', '1', -50_000)] }],
  ])('is not offered for an invoice %s', (_case, overrides) => {
    expect(paymentReminder(fixtureInvoice(overrides), TODAY, [])).toBeNull();
  });

  it('leaves out the line of a missing account, variable symbol or supplier name', () => {
    const body = bodyOf({
      variableSymbol: '',
      supplier: { ...supplier, bankAccount: ' ', party: { ...supplier.party, name: '' } },
    });
    expect(body).toBe(`Dobrý den,

dovoluji si Vám připomenout fakturu 2026-09-001, u které podle mé evidence zatím chybí úhrada.

Částka: 8 000,00 Kč
Datum splatnosti: 16. 09. 2026

Pokud platba mezitím odešla, považujte prosím tuto zprávu za bezpředmětnou. V opačném případě prosím o úhradu v nejbližších dnech.

Děkuji a přeji hezký den`);
  });

  it('keeps line breaks and control characters of the data from forging lines', () => {
    const reminder = paymentReminder(
      fixtureInvoice({
        number: '7\r\nBcc: a@b.cz',
        supplier: {
          ...supplier,
          bankAccount: '1/0800\u2028Účet: 2/0100',
          party: { ...supplier.party, name: 'Ukázka\u0000\n\ts.r.o.' },
        },
      }),
      TODAY,
      [],
    );
    expect(reminder?.subject).toBe('Připomínka platby: faktura 7 Bcc: a@b.cz');
    expect(reminder?.body).toContain('připomenout fakturu 7 Bcc: a@b.cz, u které');
    expect(reminder?.body).toContain('\nÚčet: 1/0800 Účet: 2/0100\n');
    expect(reminder?.body.endsWith('\nUkázka s.r.o.')).toBe(true);
  });
});

describe('paymentReminder after a partial credit note', () => {
  it('asks for what is still owed and names the credit note', () => {
    const invoice = fixtureInvoice({ items: [fixtureItem('Vývoj', '1', 100_000)] });
    const credit = fixtureCredit(invoice, {
      number: 'D2026-001',
      items: [fixtureItem('Snížení ceny', '1', 40_000)],
    });
    expect(paymentReminder(invoice, TODAY, [credit])?.body).toContain(
      '\nČástka: 600,00 Kč po odečtení dobropisu D2026-001\n',
    );
  });
});
