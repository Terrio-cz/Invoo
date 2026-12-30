import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../domain/invoice';
import { fixtureDiscounted, fixtureInvoice } from '../../test/invoiceFixture';
import { InvoicePaper } from './InvoicePaper';

/** The printed text, tags as "|", no-break spaces as plain ones. */
const textOf = (invoice: Invoice) =>
  renderToStaticMarkup(<InvoicePaper invoice={invoice} logo={null} />)
    .replace(/(<[^>]*>)+/g, '|')
    .replace(/\u00a0/g, ' ');

const payer = () => ({ ...fixtureInvoice().supplier, vatPayer: true });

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

  it('prints no discount column when only the whole invoice has a discount', () => {
    const text = textOf(fixtureInvoice({ discount: { kind: 'amount', cents: 50_000 } }));
    expect(text).toContain('|Cena za j.|Celkem|');
    expect(text).toContain('|Součet položek|8 000,00 Kč|Sleva|-500,00 Kč|');
  });
});
