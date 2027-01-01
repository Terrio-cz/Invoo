import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { fixtureProfile, fixtureReverseCharge } from '../../test/invoiceFixture';
import { VatSummary } from './VatSummary';

function render(vatPayer: boolean): string {
  return renderToStaticMarkup(
    <VatSummary invoices={[fixtureReverseCharge()]} profile={fixtureProfile({ vatPayer })} profileSaved />,
  );
}

describe('VatSummary', () => {
  it('shows nothing to a non-payer, even with invoices issued as a payer', () => {
    expect(render(false)).toBe('');
  });

  it('shows a payer a closed panel without any rows', () => {
    const html = render(true);
    expect(html).toContain('<summary><span class="yearly__title">DPH za měsíc nebo čtvrtletí</span>');
    expect(html).not.toContain('<table');
    expect(html).not.toContain('open=""');
  });
});
