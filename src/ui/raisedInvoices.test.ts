import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import { copyKey } from './raisedInvoices';

const row = (id: string) => fixtureItem('Práce', '1', 100_000, 0, id);

describe('copyKey', () => {
  it('does not fit another invoice that got the number of the copy', () => {
    const copy = fixtureInvoice({ id: '2026-09-002', items: [row('3f2a9c1e')] });
    const loaded = fixtureInvoice({ id: '2026-09-002', items: [row('b07d55aa')] });
    expect(copyKey(loaded)).not.toBe(copyKey(copy));
  });

  it('fits the copy again when it is reopened', () => {
    const copy = fixtureInvoice({ id: '2026-09-002', items: [row('3f2a9c1e')] });
    expect(copyKey(structuredClone(copy))).toBe(copyKey(copy));
  });
});
