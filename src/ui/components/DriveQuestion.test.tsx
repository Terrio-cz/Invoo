import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { emptyAppData, type AppData } from '../../storage/appData';
import { MemoryStorage } from '../../storage/memoryStorage';
import { FakeBrowser, FakeTab } from '../../test/fakeLinkedFile';
import { fixtureInvoice } from '../../test/invoiceFixture';
import { DriveQuestion } from './DriveQuestion';
import { ToastProvider } from './Toast';

const { sync } = new FakeTab(new FakeBrowser(new MemoryStorage()));
const withInvoices = (...numbers: string[]): AppData => ({
  ...emptyAppData(),
  invoices: numbers.map((number) => fixtureInvoice({ id: number, number })),
});

describe('DriveQuestion', () => {
  it.each([
    ['here', withInvoices('001', '002'), withInvoices('001'), ['Faktury z tohohle zařízení', 'Faktury z Google Disku']],
    [
      'on Google Drive',
      withInvoices('001'),
      withInvoices('001', '002'),
      ['Faktury z Google Disku', 'Faktury z tohohle zařízení'],
    ],
  ])('puts first, and recommends, the invoices that include the others: %s', (_case, local, onDrive, titles) => {
    const html = renderToStaticMarkup(
      <ToastProvider>
        <DriveQuestion local={local} onDrive={onDrive} sync={sync} />
      </ToastProvider>,
    );
    expect([...html.matchAll(/drive-choice__title">([^<]*)/g)].map((match) => match[1])).toEqual(titles);
    expect(html.indexOf('Doporučuju')).toBeLessThan(html.indexOf(titles[1] ?? ''));
    expect(html.match(/Doporučuju/g)).toHaveLength(1);
  });
});
