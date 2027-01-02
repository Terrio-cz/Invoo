import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Invoice } from '../../domain/invoice';
import { fixtureCredit, fixtureInvoice } from '../../test/invoiceFixture';
import { StatsPanel } from './StatsPanel';

vi.mock('../StoreProvider', () => ({ useStore: () => ({ data: { supplier: null, invoices: [] } }) }));

const render = (today: string) =>
  renderToStaticMarkup(
    <StatsPanel invoices={[fixtureInvoice({ issueDate: '2026-12-02', dueDate: '2026-12-16' })]} today={today} />,
  ).replaceAll('\u00a0', ' ');

describe('StatsPanel', () => {
  // In January the chart is almost all last year, under a heading of the new one.
  it('says that the chart is of the last 12 months and that this year has no invoice yet', () => {
    const html = render('2027-01-01');
    expect(html).toContain('<p class="months__caption" aria-hidden="true">Posledních 12 měsíců</p>');
    expect(html).toContain('letos zatím žádná faktura');
    expect(html).not.toContain('vystaveno na');
  });

  it('counts the invoices of the year when there are some', () => {
    const html = render('2026-12-20');
    expect(html).toContain('vystaveno na 1 faktuře');
    expect(html).not.toContain('letos zatím žádná faktura');
  });
});

describe('StatsPanel legend', () => {
  const invoice = fixtureInvoice();
  const legend = (...credits: Partial<Invoice>[]) => {
    const markup = renderToStaticMarkup(
      <StatsPanel
        invoices={[invoice, ...credits.map((credit) => fixtureCredit(invoice, credit))]}
        today="2026-10-30"
      />,
    );
    return markup.slice(markup.indexOf('class="legend"'), markup.indexOf('</ul>'));
  };

  it('names the cancelled state only when a month draws it', () => {
    expect(legend()).not.toContain('dobropisem');
    // Cancelled within its own month: the two net to nothing there.
    expect(legend({ issueDate: '2026-09-03' })).not.toContain('dobropisem');
    expect(legend({ issueDate: '2026-10-01' })).toContain('Zrušeno dobropisem');
  });
});
