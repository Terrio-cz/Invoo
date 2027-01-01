import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../domain/invoice';
import { fixtureInvoice } from '../../test/invoiceFixture';
import { drawInvoice } from './invoicePrint';

interface Written {
  text: string;
  /** The baseline on the sheet. */
  y: number;
}

/** What the picture of the invoice writes, read off a canvas that only keeps the words and where they land. */
function written(invoice: Invoice): Written[] {
  const words: Written[] = [];
  let shift = 0;
  const canvas: Record<string, unknown> = {
    translate: (_x: number, y: number) => (shift += y),
    fillText: (text: string, _x: number, y: number) => words.push({ text, y: y + shift }),
    measureText: (text: string) => ({ width: text.length * 6 }),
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
});
