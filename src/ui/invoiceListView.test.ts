import { beforeEach, describe, expect, it } from 'vitest';
import { fixtureInvoice } from '../test/invoiceFixture';
import { keepListView, returnToListView, type ListView } from './invoiceListView';

const first = fixtureInvoice({ id: 'a' });
const second = fixtureInvoice({ id: 'b' });
const view: ListView = { filter: 'paid', query: 'vzorek', sort: { key: 'total', direction: 'asc' } };

describe('returnToListView', () => {
  beforeEach(() => keepListView(view, [first, second]));

  it('returns the view as it was left', () => {
    expect(returnToListView([first, second])).toEqual(view);
  });

  it('clears the search and the filter, not the sort, when an invoice was added', () => {
    expect(returnToListView([first, second, fixtureInvoice({ id: 'c' })])).toEqual({
      filter: 'all',
      query: '',
      sort: { key: 'total', direction: 'asc' },
    });
  });

  it('keeps the view when an invoice was deleted', () => {
    expect(returnToListView([first])).toEqual(view);
  });
});
