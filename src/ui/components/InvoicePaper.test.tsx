import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../domain/invoice';
import { TEMPLATES } from '../../domain/invoiceAppearance';
import { fixtureDiscounted, fixtureInvoice, fixtureItem, fixtureReverseCharge } from '../../test/invoiceFixture';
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
});
