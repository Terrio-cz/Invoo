import { describe, expect, it } from 'vitest';
import { fixtureInvoice, fixtureItem } from '../test/invoiceFixture';
import { emptyParty, type Party } from './invoice';
import { hasSentence, isEmptySentence, withSentence, type Sentence } from './sentenceDraft';

const SENTENCE: Sentence = { customer: ' Kavárna Smyšlenka ', description: 'Návrh nabídky', unitPriceCents: 850_000 };

const untouched = () => fixtureInvoice({ customer: emptyParty(), items: [fixtureItem('', '1', 0, 21, 'row')] });

describe('hasSentence', () => {
  it('finds nothing in an untouched draft, also one with only a note or a number', () => {
    expect(hasSentence(untouched())).toBe(false);
    expect(hasSentence({ ...untouched(), note: 'Děkuji.', number: 'A-7' })).toBe(false);
  });

  it.each([
    ['a customer name', { customer: { ...emptyParty(), name: 'Zrnko' } }],
    ['only the IČO of a customer', { customer: { ...emptyParty(), ico: '00001121' } }],
    ['an item text', { items: [fixtureItem('Web', '1', 0)] }],
    ['an item price', { items: [fixtureItem('', '1', 100)] }],
    ['text in a later item', { items: [fixtureItem('', '1', 0), fixtureItem('Web', '1', 0, 0, 'second')] }],
  ])('finds %s', (_what, change) => {
    expect(hasSentence({ ...untouched(), ...change })).toBe(true);
  });
});

describe('isEmptySentence', () => {
  it('ignores spaces and counts a price alone', () => {
    expect(isEmptySentence({ customer: '  ', description: '', unitPriceCents: 0 })).toBe(true);
    expect(isEmptySentence({ customer: '', description: '', unitPriceCents: 1 })).toBe(false);
  });
});

describe('withSentence', () => {
  it('writes the sentence and keeps the rest of the draft, the row included', () => {
    const draft = { ...untouched(), note: 'Děkuji.', number: 'A-7' };
    const written = withSentence(draft, SENTENCE, [], true);
    expect(written).toMatchObject({ note: 'Děkuji.', number: 'A-7' });
    expect(written.customer).toEqual({ ...emptyParty(), name: 'Kavárna Smyšlenka' });
    expect(written.items).toEqual([
      { id: 'row', description: 'Návrh nabídky', quantity: '1', unit: 'ks', unitPriceCents: 850_000, vatRate: 21 },
    ]);
  });

  it('takes the details of a saved customer of the same name', () => {
    const saved: Party = {
      name: 'Kavárna Smyšlenka',
      street: 'Vymyšlená 3',
      city: 'Praha',
      zip: '110 00',
      ico: '00001121',
      dic: '',
    };
    const written = withSentence(untouched(), { ...SENTENCE, customer: 'kavárna smyšlenka' }, [saved], true);
    expect(written.customer).toEqual(saved);
  });

  it('starts the item of the sentence afresh: a quantity and a discount left in it do not apply', () => {
    const draft = untouched();
    const left = { ...draft.items[0]!, quantity: '10', discount: { kind: 'percent' as const, basisPoints: 1000 } };
    const written = withSentence({ ...draft, items: [left] }, SENTENCE, [], true);
    expect(written.items).toEqual([
      { id: 'row', description: 'Návrh nabídky', quantity: '1', unit: 'ks', unitPriceCents: 850_000, vatRate: 21 },
    ]);
  });

  it('takes neither of two saved customers of one name who both have details', () => {
    const one = { name: 'Jan Novák', street: 'Vymyšlená 1', city: 'Praha', zip: '110 00', ico: '00001121', dic: '' };
    const other = { ...one, street: 'Smyšlená 2', city: 'Brno', zip: '602 00', ico: '00001139' };
    const written = withSentence(untouched(), { ...SENTENCE, customer: 'Jan Novák' }, [one, other], true);
    expect(written.customer).toEqual({ name: 'Jan Novák', street: '', zip: '', city: '', ico: '', dic: '' });
  });

  it('prefers the saved customer of that name that has details', () => {
    const empty: Party = { ...emptyParty(), name: 'Zrnko' };
    const full: Party = { ...empty, street: 'Kávová 3', ico: '90000005' };
    expect(withSentence(untouched(), { ...SENTENCE, customer: 'Zrnko' }, [empty, full], true).customer).toEqual(full);
  });

  it('leaves the customer of the draft when the sentence names none', () => {
    const draft = { ...untouched(), customer: { ...emptyParty(), city: 'Brno' } };
    expect(withSentence(draft, { ...SENTENCE, customer: '' }, [], true).customer.city).toBe('Brno');
  });

  // The sentence says "bez DPH": 100,00 and 21 % of it.
  it.each<[string, boolean, 0 | 21, boolean, number]>([
    ['with VAT into a draft with prices including it', true, 21, true, 12_100],
    ['at the rate a former non-payer gets', false, 0, true, 12_100],
    ['as it is for a non-payer whose draft remembers the choice', true, 21, false, 10_000],
  ])('writes the price %s', (_, wasPayer, vatRate, vatPayer, expected) => {
    const supplier = { ...fixtureInvoice().supplier, vatPayer: wasPayer };
    const draft = {
      ...untouched(),
      supplier,
      items: [fixtureItem('', '1', 0, vatRate, 'row')],
      pricesWithVat: true as const,
    };
    const written = withSentence(draft, { ...SENTENCE, unitPriceCents: 10_000 }, [], vatPayer);
    expect(written.items[0]?.unitPriceCents).toBe(expected);
  });
});
