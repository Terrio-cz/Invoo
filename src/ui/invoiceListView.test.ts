import { beforeEach, describe, expect, it } from 'vitest';
import { creditBalances } from '../domain/creditBalance';
import { paidLock } from '../domain/creditLock';
import type { Invoice } from '../domain/invoice';
import { fixtureCredit, fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import { keepListView, paymentButton, returnToListView, type ListView } from './invoiceListView';

const first = fixtureInvoice({ id: 'a' });
const second = fixtureInvoice({ id: 'b' });
const view: ListView = { filter: 'paid', query: 'vzorek', sort: { key: 'total', direction: 'asc' }, shown: 400 };

describe('returnToListView', () => {
  beforeEach(() => keepListView(view, [first, second]));

  it('returns the view as it was left', () => {
    expect(returnToListView([first, second])).toEqual(view);
  });

  it('clears the search and the filter, not the sort or the shown rows, when an invoice was added', () => {
    expect(returnToListView([first, second, fixtureInvoice({ id: 'c' })])).toEqual({
      filter: 'all',
      query: '',
      sort: { key: 'total', direction: 'asc' },
      shown: 400,
    });
  });

  it.each([
    ['customer', { customer: { ...second.customer, name: 'Jiný Vzorek s.r.o.' } }],
    ['issue date', { issueDate: '2026-10-01' }],
  ])('clears the search and the filter when a known number has another %s', (_field, change) => {
    expect(returnToListView([first, fixtureInvoice({ id: 'b', ...change })])).toEqual({
      filter: 'all',
      query: '',
      sort: { key: 'total', direction: 'asc' },
      shown: 400,
    });
  });

  it.each([
    ['one IČO that fails its check for another', { ico: '12345678' }, { ico: '87654321' }],
    ['another name next to a valid IČO', { ico: '90000005' }, { ico: '90000005', name: 'Omega' }],
  ])('clears the search and the filter when the customer of a known number got %s', (_change, before, after) => {
    const known = fixtureInvoice({ id: 'b', customer: { ...second.customer, ...before } });
    keepListView(view, [first, known]);
    const edited = fixtureInvoice({ id: 'b', customer: { ...second.customer, ...after } });
    expect(returnToListView([first, edited])).toEqual({
      filter: 'all',
      query: '',
      sort: { key: 'total', direction: 'asc' },
      shown: 400,
    });
  });

  it('keeps the view when the items of a known invoice were edited', () => {
    const edited = fixtureInvoice({ id: 'b', items: [fixtureItem('Tisk', '2', 100)], note: 'Doplněno' });
    expect(returnToListView([first, edited])).toEqual(view);
  });

  it('keeps the view when an invoice was deleted', () => {
    expect(returnToListView([first])).toEqual(view);
  });
});

describe('paymentButton', () => {
  const states = [false, true].flatMap((paid) =>
    (['no', 'partial', 'full'] as const).map((credit) => ({ paid, credit })),
  );
  const documents = ({ paid, credit }: (typeof states)[number]): Invoice[] => {
    const original = fixtureInvoice({ paid, paidAt: paid ? '2026-09-10' : null });
    if (credit === 'no') return [original];
    const items = credit === 'full' ? original.items : [fixtureItem('Sleva', '1', 100_000)];
    return [original, fixtureCredit(original, { items })];
  };

  it.each(states)('shows exactly what the lock allows: paid $paid, $credit credit', (state) => {
    const invoices = documents(state);
    const balances = creditBalances(invoices);
    for (const document of invoices) {
      const refused = paidLock(invoices, document.id, document.paid ? null : '2027-02-01');
      const expected = refused ? null : document.paid ? 'undo' : 'pay';
      expect(paymentButton(document, balances.get(document.id)), document.number).toBe(expected);
    }
  });
});
