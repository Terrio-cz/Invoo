import { describe, expect, it } from 'vitest';
import { parseAresCompany } from './aresCompany';

const ICO = '00001121';

const response = (changes: Record<string, unknown> = {}) => ({
  ico: ICO,
  obchodniJmeno: 'Smyšlená pekárna s.r.o.',
  dic: 'CZ00001121',
  sidlo: { kodStatu: 'CZ', nazevUlice: 'Mlýnská', cisloDomovni: 12, nazevObce: 'Vymyšlenov', psc: 76332 },
  ...changes,
});

describe('parseAresCompany', () => {
  it('maps a full response to the invoice details', () => {
    expect(parseAresCompany(response({ datumZaniku: '2025-03-31' }), ICO)).toEqual({
      name: 'Smyšlená pekárna s.r.o.',
      street: 'Mlýnská 12',
      zip: '763 32',
      city: 'Vymyšlenov',
      ico: '00001121',
      dic: 'CZ00001121',
      endedOn: '2025-03-31',
      addressUnsplit: false,
      vatRegistrationEnded: false,
    });
  });

  it('flags an address that ARES gave as one text in an order that cannot be split', () => {
    const sidlo = { textovaAdresa: 'Lhotov, Mlýnská 12, PSČ 76332' };
    expect(parseAresCompany(response({ sidlo }), ICO)).toMatchObject({
      street: 'Lhotov, Mlýnská 12',
      zip: '763 32',
      city: '',
      addressUnsplit: true,
    });
  });

  it.each([
    { source: 'the group DIČ of a VAT group member', changes: { dicSkDph: 'CZ699999999' }, dic: 'CZ699999999' },
    { source: 'its own DIČ when the group field holds none', changes: { dicSkDph: 'N/A' }, dic: 'CZ00001121' },
    { source: 'no DIČ for a company that is not registered', changes: { dic: undefined }, dic: '' },
  ])('takes $source', ({ changes, dic }) => {
    expect(parseAresCompany(response(changes), ICO)).toMatchObject({ dic });
  });

  it.each([
    { state: 'ended', changes: { seznamRegistraci: { stavZdrojeDph: 'ZANIKLY' } }, ended: true },
    { state: 'active', changes: { seznamRegistraci: { stavZdrojeDph: 'AKTIVNI' } }, ended: false },
    { state: 'missing with the whole register list', changes: {}, ended: false },
    {
      state: 'missing in the register list',
      changes: { seznamRegistraci: { stavZdrojeRes: 'ZANIKLY' } },
      ended: false,
    },
    { state: 'unknown', changes: { seznamRegistraci: { stavZdrojeDph: 'NOVY_STAV' } }, ended: false },
    {
      state: 'active for the group, ended for the member',
      changes: {
        dicSkDph: 'CZ699999999',
        seznamRegistraci: { stavZdrojeDph: 'ZANIKLY', stavZdrojeSkDph: 'AKTIVNI' },
      },
      ended: false,
    },
    {
      state: 'ended for the group, active for the member',
      changes: {
        dicSkDph: 'CZ699999999',
        seznamRegistraci: { stavZdrojeDph: 'AKTIVNI', stavZdrojeSkDph: 'ZANIKLY' },
      },
      ended: true,
    },
    {
      state: 'ended for a company whose group field holds no DIČ',
      changes: { dicSkDph: 'N/A', seznamRegistraci: { stavZdrojeDph: 'ZANIKLY' } },
      ended: true,
    },
  ])('reads the VAT registration state $state as ended: $ended', ({ changes, ended }) => {
    expect(parseAresCompany(response(changes), ICO)).toMatchObject({ vatRegistrationEnded: ended });
  });

  it.each([
    { problem: 'a text list', seznamRegistraci: 'ZANIKLY' },
    { problem: 'an array list', seznamRegistraci: [{ stavZdrojeDph: 'ZANIKLY' }] },
    { problem: 'a null list', seznamRegistraci: null },
    { problem: 'a numeric state', seznamRegistraci: { stavZdrojeDph: 42 } },
  ])('keeps the company when the register state is malformed: $problem', ({ seznamRegistraci }) => {
    expect(parseAresCompany(response({ seznamRegistraci }), ICO)).toMatchObject({
      name: 'Smyšlená pekárna s.r.o.',
      dic: 'CZ00001121',
      vatRegistrationEnded: false,
    });
  });

  it('leaves the address empty when the response has none', () => {
    expect(parseAresCompany(response({ sidlo: undefined }), ICO)).toMatchObject({ street: '', zip: '', city: '' });
  });

  it.each([
    { problem: 'null', json: null },
    { problem: 'an array', json: [response()] },
    { problem: 'another company', json: response({ ico: '00000400' }) },
    { problem: 'no name', json: response({ obchodniJmeno: undefined }) },
    { problem: 'a blank name', json: response({ obchodniJmeno: ' \u200b ' }) },
    { problem: 'a numeric name', json: response({ obchodniJmeno: 42 }) },
    { problem: 'a name over 300 characters', json: response({ obchodniJmeno: 'a'.repeat(301) }) },
    { problem: 'an address that is not an object', json: response({ sidlo: 'Mlýnská 12' }) },
    {
      problem: 'a PSČ that is an object',
      json: response({ sidlo: { cisloDomovni: 12, nazevObce: 'Vymyšlenov', psc: {} } }),
    },
  ])('rejects $problem', ({ json }) => {
    expect(parseAresCompany(json, ICO)).toBeNull();
  });

  it('accepts a name of exactly 300 characters', () => {
    const name = 'a'.repeat(300);
    expect(parseAresCompany(response({ obchodniJmeno: name }), ICO)).toMatchObject({ name });
  });

  it('reduces line breaks, control and invisible characters in a name to single spaces', () => {
    const obchodniJmeno = '  Smyšlená\r\n\t\u0000pekárna\u202e s.r.o.\n';
    expect(parseAresCompany(response({ obchodniJmeno }), ICO)).toMatchObject({ name: 'Smyšlená pekárna s.r.o.' });
  });
});
