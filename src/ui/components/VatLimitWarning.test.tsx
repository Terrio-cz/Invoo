import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Invoice } from '../../domain/invoice';
import { fixtureInvoice, fixtureItem, fixtureProfile } from '../../test/invoiceFixture';
import { VatLimitWarning } from './VatLimitWarning';

const invoiced = (cents: number, issueDate = '2026-09-02'): Invoice =>
  fixtureInvoice({ id: issueDate, issueDate, items: [fixtureItem('Práce', '1', cents)] });

const render = (invoices: Invoice[], vatPayer = false) =>
  renderToStaticMarkup(
    <VatLimitWarning invoices={invoices} profile={fixtureProfile({ vatPayer })} today="2026-10-30" />,
  ).replaceAll('\u00a0', ' ');

const NEAR = 'Blížíš se limitu pro DPH.';
const OVER = 'Limit pro DPH je překročený.';

describe('VatLimitWarning', () => {
  // The limits as the README states them: warned from 1 600 000 Kč, exceeded above 2 000 000 Kč.
  it('says nothing under 1 600 000 Kč', () => {
    expect(render([invoiced(159_999_999)])).toBe('');
  });

  it.each([
    [160_000_000, NEAR],
    [200_000_000, NEAR],
    [200_000_001, OVER],
  ])('with a turnover of %i haléřů says %s and leads to the summaries', (cents, said) => {
    const html = render([invoiced(cents)]);
    expect(html).toContain(said);
    expect(html).toContain('href="#prehledy"');
  });

  it('names the year, its turnover and the limit', () => {
    expect(render([invoiced(170_000_000)])).toContain('Za rok 2026 máš obrat 1 700 000,00 Kč, limit je 2 000 000 Kč.');
  });

  it('says nothing to a VAT payer', () => {
    expect(render([invoiced(300_000_000)], true)).toBe('');
  });

  it('says that last year was over the limit before it speaks of this year', () => {
    const html = render([invoiced(200_000_001, '2025-03-01'), invoiced(170_000_000)]);
    expect(html).toContain(OVER);
    expect(html).toContain('Za rok 2025 máš obrat 2 000 000,01 Kč');
    expect(html).not.toContain(NEAR);
  });
});
