import { beforeEach, describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import { keepListView, returnToListView, type ListView } from './invoiceListView';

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

  it('keeps the view when the items of a known invoice were edited', () => {
    const edited = fixtureInvoice({ id: 'b', items: [fixtureItem('Tisk', '2', 100)], note: 'Doplněno' });
    expect(returnToListView([first, edited])).toEqual(view);
  });

  it('keeps the view when an invoice was deleted', () => {
    expect(returnToListView([first])).toEqual(view);
  });
});
