import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getStatus } from '../../domain/invoiceStatus';
import { fixtureInvoice } from '../../test/invoiceFixture';
import { FlightPath } from './FlightPath';

const render = (change: Parameters<typeof fixtureInvoice>[0], today: string) => {
  const invoice = fixtureInvoice(change);
  return renderToStaticMarkup(
    <FlightPath invoice={invoice} status={getStatus(invoice, today, undefined)} today={today} />,
  );
};

// The fixture is issued on 2. 9. 2026 and due on 16. 9. 2026.
describe('FlightPath', () => {
  it('has flown nothing before the invoice is sent', () => {
    const html = render({ sentAt: null }, '2026-09-09');
    expect(html).not.toContain('path__flown');
    expect(html).toContain('vystaveno <strong>2. září</strong>');
    expect(html).toContain('splatnost <strong>16. září</strong>');
  });

  it('has flown half of the way in the middle of the term', () => {
    expect(render({ sentAt: '2026-09-02' }, '2026-09-09')).toContain('M26.0 118.0Q113.0 28.0 200.0 28.0');
  });

  it('has arrived when paid and says when', () => {
    const html = render({ paid: true, paidAt: '2026-09-05' }, '2026-09-09');
    expect(html).toContain('zaplaceno <strong>5. září</strong>');
    expect(html).toContain('Q200.0 -62.0 374.0 118.0');
  });

  it('says there is no date for a paid invoice with an unknown one', () => {
    expect(render({ paid: true, paidAt: null }, '2026-09-09')).toContain('zaplaceno <strong>bez data</strong>');
  });
});
