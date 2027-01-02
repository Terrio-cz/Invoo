import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryStorage } from '../../storage/memoryStorage';
import { fixtureInvoice, fixtureProfile } from '../../test/invoiceFixture';
import { useAccountantChoice } from '../accountantChoice';
import { AccountantExport } from './AccountantExport';
import { AccountantExportBody } from './AccountantExportBody';
import { IncomeSummary } from './IncomeSummary';
import { ToastProvider } from './Toast';
import { VatSummary } from './VatSummary';

/** The page as the browser opens it anew in the same tab, with what the panel kept there. */
function tabWith(panel: string, choice: object): void {
  const sessionStorage = new MemoryStorage();
  sessionStorage.setItem(`invoo.panel.${panel}`, JSON.stringify(choice));
  vi.stubGlobal('window', { sessionStorage });
}

const invoices = [fixtureInvoice({ issueDate: '2026-03-10' })];
const selected = (value: string | number, label: string) => `<option value="${value}" selected="">${label}</option>`;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the export for the accountant on a page opened anew', () => {
  /** The opened panel's fields over what the tab kept; the panel itself fetches them only in a browser. */
  function Fields({ today }: { today: string }) {
    const [choice, choose] = useAccountantChoice();
    return <AccountantExportBody invoices={invoices} vatPayer={false} today={today} choice={choice} choose={choose} />;
  }
  const render = (today: string) =>
    renderToStaticMarkup(
      <ToastProvider>
        <AccountantExport invoices={invoices} vatPayer={false} today={today} />
        <Fields today={today} />
      </ToastProvider>,
    );

  it('is open with the period the user picked', () => {
    tabWith('accountantExport', { open: true, kind: 'quarter', by: 'taxableSupplyDate', year: 2025, quarter: 2 });
    const html = render('2026-09-02');
    expect(html).toContain('<details class="card yearly accountant-export" open="">');
    expect(html).toContain(selected('quarter', 'Čtvrtletí'));
    expect(html).toContain(selected('taxableSupplyDate', 'DUZP'));
    expect(html).toContain(selected(2025, '2025'));
    expect(html).toContain(selected(2, '2. čtvrtletí'));
  });

  it('keeps the two days of a period of the user’s own', () => {
    tabWith('accountantExport', { kind: 'custom', from: '2026-03-01', to: '2026-03-15' });
    const html = render('2026-09-02');
    expect(html).toContain('value="2026-03-01"');
    expect(html).toContain('value="2026-03-15"');
  });

  it('moves what the user left alone on with the day', () => {
    tabWith('accountantExport', { open: true, by: 'taxableSupplyDate' });
    expect(render('2026-09-02')).toContain(selected(8, 'Srpen'));
    expect(render('2026-10-02')).toContain(selected(9, 'Září'));
  });

  it('is as new when what was kept is not a period', () => {
    tabWith('accountantExport', { open: 1, kind: 'week', year: 2025.5, month: 13, from: '2026-02-30' });
    const html = render('2026-09-02');
    expect(html).toContain('<details class="card yearly accountant-export">');
    expect(html).toContain(selected('month', 'Měsíc'));
    expect(html).toContain(selected(2026, '2026'));
    expect(html).toContain(selected(8, 'Srpen'));
  });
});

describe('the VAT summary on a page opened anew', () => {
  const render = () =>
    renderToStaticMarkup(
      <ToastProvider>
        <VatSummary invoices={invoices} profile={fixtureProfile({ vatPayer: true })} profileSaved />
      </ToastProvider>,
    );

  it('is open with the kind and the period the user picked', () => {
    vi.useFakeTimers({ now: new Date('2026-09-02T08:00:00.000Z') });
    tabWith('vatSummary', { open: true, kind: 'quarter', quarter: { kind: 'quarter', year: 2026, quarter: 1 } });
    const html = render();
    expect(html).toContain('<details class="card yearly vat-summary" open="">');
    expect(html).toContain('<button type="button" aria-pressed="true">Čtvrtletně</button>');
    expect(html).toMatch(/<option value="2026-Q1" selected="">/);
  });

  it('moves an untouched period on with the day, and takes no period of the other kind', () => {
    vi.useFakeTimers({ now: new Date('2026-09-02T08:00:00.000Z') });
    tabWith('vatSummary', { open: true, month: { kind: 'quarter', year: 2026, quarter: 1 } });
    expect(render()).toMatch(/<option value="2026-08" selected="">/);
    vi.setSystemTime(new Date('2026-10-02T08:00:00.000Z'));
    expect(render()).toMatch(/<option value="2026-09" selected="">/);
  });
});

describe('the income summary on a page opened anew', () => {
  const render = () =>
    renderToStaticMarkup(
      <ToastProvider>
        <IncomeSummary invoices={invoices} profile={fixtureProfile()} profileSaved />
      </ToastProvider>,
    );
  const year = (html: string) => html.match(/<option value="(\d+)" selected="">\d{4}</)?.[1];

  it('is open with the year and the rate the user picked', () => {
    vi.useFakeTimers({ now: new Date('2026-09-02T08:00:00.000Z') });
    tabWith('incomeSummary', { open: true, year: 2024, rate: 40 });
    const html = render();
    expect(html).toContain('<details class="card yearly income-summary" open="">');
    expect(html).toContain(selected(2024, '2024'));
    expect(html).toMatch(/<option value="40" selected="">40 %/);
  });

  it('takes no rate the law does not know', () => {
    tabWith('incomeSummary', { rate: 50 });
    expect(render()).toMatch(/<option value="60" selected="">60 %/);
  });

  it('moves an untouched year on with the day', () => {
    vi.useFakeTimers({ now: new Date('2026-06-30T08:00:00.000Z') });
    tabWith('incomeSummary', { rate: 40 });
    expect(year(render())).toBe('2025');
    vi.setSystemTime(new Date('2026-07-01T08:00:00.000Z'));
    expect(year(render())).toBe('2026');
  });

  it('keeps a picked year when the day moves on', () => {
    vi.useFakeTimers({ now: new Date('2026-06-30T08:00:00.000Z') });
    tabWith('incomeSummary', { year: 2024 });
    expect(year(render())).toBe('2024');
    vi.setSystemTime(new Date('2026-07-01T08:00:00.000Z'));
    expect(year(render())).toBe('2024');
  });
});
