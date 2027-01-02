import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../domain/invoice';
import { fixtureCredit, fixtureInvoice, fixtureItem, fixtureWithVat } from '../../test/invoiceFixture';
import { drawInvoice } from './invoicePrint';

interface Written {
  text: string;
  /** The baseline on the sheet. */
  y: number;
}

/** What the picture of the invoice writes, read off a canvas that only keeps the words and where they land. */
function written(invoice: Invoice, circles: number[] = []): Written[] {
  const words: Written[] = [];
  let shift = 0;
  const canvas: Record<string, unknown> = {
    translate: (_x: number, y: number) => (shift += y),
    fillText: (text: string, _x: number, y: number) => words.push({ text, y: y + shift }),
    measureText: (text: string) => ({ width: text.length * 6 }),
    arc: (_x: number, _y: number, radius: number) => circles.push(radius),
  };
  const context = new Proxy(canvas, { get: (target, key: string) => target[key] ?? (() => {}) });
  drawInvoice({ getContext: () => context } as unknown as HTMLCanvasElement, invoice);
  return words;
}

const payer = (email: string, paymentMethod: string): Invoice => {
  const { party, bankAccount } = fixtureInvoice().supplier;
  return fixtureInvoice({
    supplier: { party: { ...party, dic: 'CZ90000005' }, vatPayer: true, email, registryNote: '', bankAccount },
    paymentMethod,
  });
};

describe('drawInvoice', () => {
  it('writes the e-mail of the supplier and the way of payment the invoice page shows', () => {
    const texts = written(payer('ucetni@example.test', 'Převodem')).map(({ text }) => text);
    expect(texts).toContain('ucetni@example.test');
    expect(texts).toContain('Způsob úhrady: Převodem');
  });

  it('writes neither line for an invoice without them', () => {
    const texts = written(payer('', '  ')).map(({ text }) => text);
    expect(texts.filter((text) => text.includes('@') || text.startsWith('Způsob úhrady'))).toEqual([]);
  });

  it('moves the dates down under a supplier of five lines', () => {
    const words = written(payer('ucetni@example.test', 'Převodem'));
    const at = (wanted: string) => words.find(({ text }) => text === wanted)!.y;
    expect(at('Vystaveno') - at('ucetni@example.test')).toBeGreaterThanOrEqual(40);
  });

  it('names the percent of a discount on the whole invoice', () => {
    const invoice = { ...payer('', ''), discount: { kind: 'percent' as const, basisPoints: 1000 } };
    expect(written(invoice).map(({ text }) => text)).toContainEqual(expect.stringMatching(/^Sleva 10\s%$/));
  });

  it('heads and prices the lines with VAT as the page does', () => {
    const texts = written(fixtureWithVat()).map(({ text }) => text.replace(/\s/g, ' '));
    expect(texts).toEqual(
      expect.arrayContaining(['Cena bez DPH', 'Celkem s DPH', '82,64 Kč', '17,36 Kč', '100,00 Kč']),
    );
    expect(texts.filter((text) => text === 'Základ')).toHaveLength(1);
  });

  it('prices the last partial credit note at its base as the page does', () => {
    const items = [fixtureItem('Snížení ceny', '1', 3_334, 21)];
    const credit = fixtureCredit(fixtureWithVat(), { items }, { vatCents: { 21: 580 } });
    expect(written(credit).map(({ text }) => text.replace(/\s/g, ' '))).toContain('27,54 Kč');
  });

  it('writes the account, the symbol and why there is no QR code as the page does', () => {
    const { supplier } = fixtureInvoice();
    const invoice = fixtureInvoice({ supplier: { ...supplier, bankAccount: '19-2000145398/0800' } });
    const texts = written(invoice).map(({ text }) => text);
    expect(texts).toContain('Účet 19-2000145398/0800, variabilní symbol 202609001');
    expect(texts).toContain('Pro QR platbu doplň platné číslo účtu.');
  });

  it.each([
    ['invoo', 4],
    ['klasik', 0],
  ] as const)('draws the eyes beside the brand line of the %s template only: %i circles', (template, count) => {
    const invoice = fixtureInvoice({ appearance: { ...fixtureInvoice().appearance, template } });
    const circles: number[] = [];
    written(invoice, circles);
    expect(circles).toHaveLength(count);
  });
});
