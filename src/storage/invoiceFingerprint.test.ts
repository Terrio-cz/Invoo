import { describe, expect, it } from 'vitest';
import type { Invoice } from '../domain/invoice';
import { fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import { emptyAppData } from './appData';
import { invoiceFingerprints } from './invoiceFingerprint';

const printOf = async (invoice: Invoice) => {
  const prints = await invoiceFingerprints({ ...emptyAppData(), invoices: [invoice] });
  return prints?.get(invoice) ?? Promise.reject(new Error('No fingerprint was made.'));
};

describe('invoiceFingerprints', () => {
  it.each<[string, Partial<Invoice>]>([
    ['id', { id: '2026-09-001-2' }],
    ['number', { number: '2026-09-001 ' }],
    ['row id', { items: [fixtureItem('Vývoj', '10', 80_000, 0, '0a1b2c3d')] }],
    ['price', { items: [fixtureItem('Vývoj', '10', 80_001)] }],
    ['note', { note: 'x' }],
  ])('tells an invoice from one with another %s', async (_, change) => {
    expect(await printOf(fixtureInvoice(change))).not.toBe(await printOf(fixtureInvoice()));
  });

  it('is the same once a later Invoo gives the invoice a field that is empty', async () => {
    const later = { ...fixtureInvoice(), creditOf: null, tag: '', locked: false } as Invoice;
    expect(await printOf(later)).toBe(await printOf(fixtureInvoice()));
  });
});
