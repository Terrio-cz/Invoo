import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CatalogItem, VatTreatment } from '../../domain/invoice';
import { SavedRecords } from './SavedRecords';

function rowOf(vatRate: VatTreatment, kind: Pick<CatalogItem, 'pricesWithVat'> = {}): string {
  const nothing = () => undefined;
  const html = renderToStaticMarkup(
    <SavedRecords
      customers={[]}
      items={[{ description: 'Montáž', unit: 'h', unitPriceCents: 50_000, vatRate, ...kind }]}
      onNewInvoice={nothing}
      onDeleteCustomer={nothing}
      onDeleteItem={nothing}
    />,
  );
  return html.replace(/<[^>]*>/g, '');
}

describe('SavedRecords', () => {
  it.each<[VatTreatment, string]>([
    ['reverseCharge', 'Kč / h · PDP'],
    [21, 'Kč / h · DPH 21 %'],
  ])('shows the VAT treatment %s of a saved item', (treatment, text) => {
    expect(rowOf(treatment)).toContain(text);
  });

  it('says that the price of a saved item includes VAT', () => {
    expect(rowOf(21, { pricesWithVat: true })).toContain('500 Kč / h · včetně DPH 21 %');
  });

  it('says nothing about VAT for a 0 % item, which a non-payer has too', () => {
    expect(rowOf(0)).not.toMatch(/DPH|PDP/);
  });
});
