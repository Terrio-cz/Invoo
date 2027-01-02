import { describe, expect, it } from 'vitest';
import type { AresResult } from '../czech/aresClient';
import type { AresCompany } from '../czech/aresCompany';
import type { Party } from '../domain/invoice';
import { createAresLookup } from './aresLookup';

const ICO = '00001121';
const PARTY: Party = {
  name: 'Smyšlená pekárna s.r.o.',
  street: 'Mlýnská 12',
  zip: '763 32',
  city: 'Vymyšlenov',
  ico: ICO,
  dic: 'CZ00001121',
};

const found = (changes: Partial<AresCompany> = {}): AresResult => ({
  kind: 'found',
  company: { ...PARTY, endedOn: null, addressUnsplit: false, vatRegistrationEnded: false, ...changes },
});

/** A lookup whose requests the test answers itself; the fake ignores the abort. */
function build() {
  const answers: ((result: AresResult) => void)[] = [];
  const filled: Party[] = [];
  const store = createAresLookup(() => new Promise((resolve) => answers.push(resolve)));
  return {
    store,
    filled,
    requests: () => answers.length,
    start: (ico = ICO, showsDic = true) => store.start(ico, { showsDic, fill: (party) => filled.push(party) }),
    answer: async (index: number, result: AresResult) => {
      answers[index]?.(result);
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

describe('createAresLookup', () => {
  it('hands over only the invoice details of the found company', async () => {
    const { start, answer, filled } = build();
    start();
    await answer(0, found({ endedOn: '2025-03-31' }));
    expect(filled).toEqual([PARTY]);
  });

  it('drops an answer that arrives after a reset', async () => {
    const { store, start, answer, filled } = build();
    start();
    store.reset();
    await answer(0, found());
    expect(filled).toEqual([]);
    expect(store.getSnapshot()).toEqual({ status: 'idle', message: '' });
  });

  it('drops the answer of a reset lookup while a newer one is running', async () => {
    const { store, start, answer, filled } = build();
    start();
    store.reset();
    start();
    await answer(0, found({ name: 'Stará odpověď' }));
    expect(filled).toEqual([]);
    expect(store.getSnapshot().status).toBe('loading');
  });

  it('sends one request when started again while loading', () => {
    const { start, requests } = build();
    start();
    start();
    expect(requests()).toBe(1);
  });

  it('works again after a reset', async () => {
    const { store, start, answer } = build();
    store.reset();
    start();
    await answer(0, found());
    expect(store.getSnapshot()).toEqual({ status: 'done', message: 'Hotovo, údaje jsou vyplněné. Zkontroluj je.' });
  });

  it.each([
    { missing: 'DIČ', changes: { dic: '' }, note: 'DIČ v registru není, případně ho doplň.' },
    { missing: 'address', changes: { street: '', zip: '', city: '' }, note: 'Adresa v registru není, doplň ji.' },
    { missing: 'street', changes: { street: '' }, note: 'V adrese chybí ulice, doplň ji.' },
    { missing: 'PSČ or town', changes: { zip: '', city: '' }, note: 'V adrese chybí PSČ a město, doplň ji.' },
    {
      missing: 'split of the address',
      changes: { street: 'Lhotov, Mlýnská 12', city: '', addressUnsplit: true },
      note: 'Zkontroluj ještě pole Ulice a číslo.',
    },
    {
      missing: 'existing company',
      changes: { endedOn: '2025-03-31' },
      note: 'Pozor, firma podle registru zanikla 31. 03. 2025.',
    },
    {
      missing: 'current VAT registration',
      changes: { vatRegistrationEnded: true },
      note: 'Pozor, registrace k DPH podle registru zanikla.',
    },
  ])('tells the user when there is no $missing', async ({ changes, note }) => {
    const { store, start, answer } = build();
    start();
    await answer(0, found(changes));
    expect(store.getSnapshot().message).toBe(`Hotovo, údaje jsou vyplněné. Zkontroluj je. ${note}`);
  });

  it('does not ask for a DIČ that the form does not show', async () => {
    const { store, start, answer } = build();
    start(ICO, false);
    await answer(0, found({ dic: '' }));
    expect(store.getSnapshot().message).toBe('Hotovo, údaje jsou vyplněné. Zkontroluj je.');
  });

  it('warns about an ended VAT registration even when the form does not show the DIČ', async () => {
    const { store, start, answer } = build();
    start(ICO, false);
    await answer(0, found({ vatRegistrationEnded: true }));
    expect(store.getSnapshot().message).toBe(
      'Hotovo, údaje jsou vyplněné. Zkontroluj je. Pozor, registrace k DPH podle registru zanikla.',
    );
  });

  it.each([
    { ico: ' ', message: 'Zadej IČO.' },
    { ico: '00001122', message: 'Tohle IČO nesedí, zkontroluj číslice. Nic se neodeslalo.' },
  ])('refuses the IČO "$ico" without a request', ({ ico, message }) => {
    const { store, start, requests } = build();
    start(ico);
    expect(store.getSnapshot()).toEqual({ status: 'failed', message });
    expect(requests()).toBe(0);
  });

  it('can be started again after a failure', async () => {
    const { store, start, answer, requests } = build();
    start();
    await answer(0, { kind: 'timeout' });
    expect(store.getSnapshot()).toEqual({ status: 'failed', message: 'Registr firem neodpověděl. Zkus to znovu.' });
    start();
    expect(requests()).toBe(2);
  });
});
