import { describe, expect, it } from 'vitest';
import type { Invoice } from '../domain/invoice';
import { fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import { emptyAppData } from './appData';
import { DATA_KEY, LEGACY_DATA_KEY, LEGACY_DRAFT_KEY } from './appDataStorage';
import { invoiceFingerprints } from './invoiceFingerprint';
import { readOldData, type StoredTexts } from './oldAddressData';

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

// What browsers hold at the old address, and the fingerprints the transfers that already ran made of it. The memory of
// every browser holds such fingerprints, so these texts must give these 16 characters for good. A change of what is
// read from stored data (the order of keys, a new field that is not empty, another default look) changes them: then
// every remembered invoice is unknown and a repeated transfer guesses again. Do not update the values; make the new
// field leave the fingerprint as it was.
const STORED_6 =
  '{"version":6,"supplier":{"party":{"name":"Ukázka s.r.o.","street":"Vymyšlená 1","city":"Praha","zip"' +
  ':"110 00","ico":"00001121","dic":""},"vatPayer":false,"email":"","registryNote":"Zapsáno v obchodním' +
  ' rejstříku (smyšlený záznam).","accountPrefix":"19","accountNumber":"2000145399","bankCode":"0800","' +
  'appearance":{"template":"invoo","accent":null,"logoId":null,"brandFooter":true}},"invoices":[{"id":"' +
  '2026-09-001","number":"2026-09-001","issueDate":"2026-09-02","dueDate":"2026-09-16","taxableSupplyDa' +
  'te":"2026-09-02","variableSymbol":"202609001","supplier":{"party":{"name":"Ukázka s.r.o.","street":"' +
  'Vymyšlená 1","city":"Praha","zip":"110 00","ico":"00001121","dic":""},"vatPayer":false,"email":"","r' +
  'egistryNote":"","bankAccount":"19-2000145399/0800"},"appearance":{"template":"invoo","accent":null,"' +
  'logoId":"logo-1","brandFooter":true},"customer":{"name":"Odběratel Test a.s.","street":"Testovací 5"' +
  ',"city":"Brno","zip":"602 00","ico":"","dic":""},"items":[{"id":"0a1b2c3d","description":"Vývoj","qu' +
  'antity":"10","unit":"ks","unitPriceCents":80000,"vatRate":0},{"id":"souhrn","description":"Kurz","qu' +
  'antity":"1","unit":"ks","unitPriceCents":10000,"vatRate":0}],"note":"","paymentMethod":"Převodem","s' +
  'howQr":true,"paid":true,"paidAt":"2026-09-10","sentAt":null,"remindedAt":null,"savedAt":"2026-09-02T' +
  '10:00:00.000Z"}],"customers":[],"items":[],"logos":[{"id":"logo-1","dataUrl":"data:image/png;base64,' +
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CAAA1YII="}],' +
  '"lastBackupAt":null}';
const STORED_1 =
  '{"version":1,"customers":[],"items":[],"invoices":[{"number":"2025-03-001","issueDate":"2025-03-10",' +
  '"dueDate":"2025-03-24","variableSymbol":"202503001","bankAccount":"19-2000145399/0800","paymentMetho' +
  'd":"Převodem","supplier":{"name":"Ukázka s.r.o.","street":"Vymyšlená 1","city":"110 00 Praha","ico":' +
  '"00001121","dic":""},"vatPayer":false,"registryNote":"","customer":{"name":"Odběratel Test a.s.","st' +
  'reet":"Testovací 5","city":"602 00 Brno","ico":"","dic":""},"items":[{"quantity":"2,5","unit":"h","d' +
  'escription":"Konzultace","unitPrice":"1200"}],"savedAt":"2025-03-10T09:00:00.000Z","paid":true}]}';
const DRAFT_1 =
  '{"number":"2025-03-002","issueDate":"2025-03-12","dueDate":"2025-03-26","variableSymbol":"202503002"' +
  ',"bankAccount":"19-2000145399/0800","paymentMethod":"Převodem","supplier":{"name":"Ukázka s.r.o.","s' +
  'treet":"Vymyšlená 1","city":"110 00 Praha","ico":"00001121","dic":""},"vatPayer":false,"registryNote' +
  '":"","customer":{"name":"Rozepsaný s.r.o.","street":"","city":"","ico":"","dic":""},"items":[{"quant' +
  'ity":"1","unit":"ks","description":"Návrh","unitPrice":"500"}]}';

describe('the fingerprint of stored data', () => {
  it.each<[string, StoredTexts, string]>([
    ['of schema 6, with a logo, a mark and both kinds of row ids', { [DATA_KEY]: STORED_6 }, 'POU/AESQVgojjJp0'],
    [
      'of version 1 with its unsaved invoice',
      { [LEGACY_DATA_KEY]: STORED_1, [LEGACY_DRAFT_KEY]: DRAFT_1 },
      'g/TdCttXsVTdvClY',
    ],
  ])('%s stays what the first transfers remembered', async (_, texts, print) => {
    const prints = await invoiceFingerprints(readOldData(texts).data);
    expect([...(prints?.values() ?? [])]).toEqual([print]);
  });
});
