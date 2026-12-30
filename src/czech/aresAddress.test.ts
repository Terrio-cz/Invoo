import { describe, expect, it } from 'vitest';
import { parseAresAddress } from './aresAddress';

describe('parseAresAddress', () => {
  it.each([
    {
      shape: 'a street with both numbers and a letter',
      sidlo: {
        kodStatu: 'CZ',
        nazevUlice: 'Smyšlená',
        cisloDomovni: 1234,
        cisloOrientacni: 5,
        cisloOrientacniPismeno: 'a',
        nazevCastiObce: 'Zátiší',
        nazevObce: 'Vymyšlenov',
        psc: 76332,
      },
      expected: { street: 'Smyšlená 1234/5a', zip: '763 32', city: 'Vymyšlenov' },
    },
    {
      shape: 'a Prague district',
      sidlo: {
        nazevUlice: 'Smyšlená',
        cisloDomovni: 12,
        nazevMestskehoObvodu: 'Praha 4',
        nazevMestskeCastiObvodu: 'Praha 12',
        nazevObce: 'Praha',
        psc: 14300,
      },
      expected: { street: 'Smyšlená 12', zip: '143 00', city: 'Praha 4' },
    },
    {
      shape: 'a town whose parts are not in the postal address',
      sidlo: {
        nazevUlice: 'Smyšlená',
        cisloDomovni: 12,
        nazevMestskeCastiObvodu: 'Vymyšlenov 3',
        nazevObce: 'Vymyšlenov',
        psc: 30100,
      },
      expected: { street: 'Smyšlená 12', zip: '301 00', city: 'Vymyšlenov' },
    },
    {
      shape: 'a village without streets',
      sidlo: { cisloDomovni: 10, typCisloDomovni: 1, nazevCastiObce: 'Lhotov', nazevObce: 'Lhotov', psc: 76332 },
      expected: { street: 'č.p. 10', zip: '763 32', city: 'Lhotov' },
    },
    {
      shape: 'a village part without streets',
      sidlo: { cisloDomovni: 10, typCisloDomovni: 1, nazevCastiObce: 'Dolní Díl', nazevObce: 'Lhotov', psc: 76332 },
      expected: { street: 'Dolní Díl č.p. 10', zip: '763 32', city: 'Lhotov' },
    },
    {
      shape: 'a registration number in a street',
      sidlo: { nazevUlice: 'Smyšlená', cisloDomovni: 12, typCisloDomovni: 2, nazevObce: 'Lhotov', psc: 76332 },
      expected: { street: 'Smyšlená č.ev. 12', zip: '763 32', city: 'Lhotov' },
    },
    {
      shape: 'a registration number without a street',
      sidlo: { cisloDomovni: 12, typCisloDomovni: 2, nazevCastiObce: 'Dolní Díl', nazevObce: 'Lhotov', psc: 76332 },
      expected: { street: 'Dolní Díl č.ev. 12', zip: '763 32', city: 'Lhotov' },
    },
    {
      shape: 'a non-standard address',
      sidlo: { nazevUlice: 'Smyšlená', cisloDoAdresy: '1/132a', nazevObce: 'Lhotov', pscTxt: '14200' },
      expected: { street: 'Smyšlená 1/132a', zip: '142 00', city: 'Lhotov' },
    },
    {
      shape: 'a foreign seat',
      sidlo: {
        kodStatu: 'DE',
        nazevStatu: 'Německo',
        nazevUlice: 'Musterweg',
        cisloDoAdresy: '7',
        nazevObce: 'Musterstadt',
        pscTxt: '01234',
      },
      expected: { street: 'Musterweg 7', zip: '01234', city: 'Musterstadt, Německo' },
    },
    {
      shape: 'a foreign seat without a street',
      sidlo: { kodStatu: 'DE', nazevStatu: 'Německo', cisloDoAdresy: '7', nazevObce: 'Musterdorf', pscTxt: '01234' },
      expected: { street: '7', zip: '01234', city: 'Musterdorf, Německo' },
    },
    {
      shape: 'a town and PSČ alone',
      sidlo: { nazevObce: 'Lhotov', psc: 76332 },
      expected: { street: '', zip: '763 32', city: 'Lhotov' },
    },
    {
      shape: 'a town alone, repeated in the text',
      sidlo: { nazevObce: 'Lhotov', textovaAdresa: 'Lhotov' },
      expected: { street: '', zip: '', city: 'Lhotov' },
    },
    {
      shape: 'a street without a number, when the text says less',
      sidlo: { nazevUlice: 'Smyšlená', nazevObce: 'Lhotov', psc: 76332, textovaAdresa: '76332 Lhotov' },
      expected: { street: 'Smyšlená', zip: '763 32', city: 'Lhotov' },
    },
    {
      shape: 'the number from the text when only the text has it',
      sidlo: { nazevUlice: 'Smyšlená', nazevObce: 'Lhotov', psc: 76332, textovaAdresa: 'Smyšlená 12, 76332 Lhotov' },
      expected: { street: 'Smyšlená 12', zip: '763 32', city: 'Lhotov' },
    },
    {
      shape: 'a text only',
      sidlo: { textovaAdresa: 'č.p. 118, 252 41 Lhotov' },
      expected: { street: 'č.p. 118', zip: '252 41', city: 'Lhotov' },
    },
    {
      shape: 'a text with a town part and the country',
      sidlo: { textovaAdresa: 'Smyšlená 12/3, Zátiší, 11000 Praha 1, Česká republika' },
      expected: { street: 'Smyšlená 12/3, Zátiší', zip: '110 00', city: 'Praha 1' },
    },
    {
      shape: 'a text without a PSČ, kept whole',
      sidlo: { textovaAdresa: 'Smyšlená 12, Lhotov' },
      expected: { street: 'Smyšlená 12, Lhotov', zip: '', city: '', unsplit: true },
    },
    {
      shape: 'a foreign text, whose postcode only looks like a PSČ, kept whole',
      sidlo: { kodStatu: 'DE', textovaAdresa: 'Musterweg 7, 01234 Musterstadt, Německo' },
      expected: { street: 'Musterweg 7, 01234 Musterstadt, Německo', zip: '', city: '', unsplit: true },
    },
    {
      shape: 'an orientation number alone in a street',
      sidlo: {
        nazevUlice: 'Smyšlená',
        cisloOrientacni: 5,
        cisloOrientacniPismeno: 'a',
        nazevObce: 'Lhotov',
        psc: 76332,
      },
      expected: { street: 'Smyšlená 5a', zip: '763 32', city: 'Lhotov' },
    },
    {
      shape: 'an orientation number alone without a street, which is no č.p.',
      sidlo: { cisloOrientacni: 5, nazevCastiObce: 'Dolní Díl', nazevObce: 'Lhotov', psc: 76332 },
      expected: { street: 'Dolní Díl 5', zip: '763 32', city: 'Lhotov' },
    },
    {
      shape: 'dashes in place of a street as no street',
      sidlo: { nazevUlice: '---', cisloDomovni: 10, typCisloDomovni: 1, nazevObce: 'Lhotov', psc: 76332 },
      expected: { street: 'č.p. 10', zip: '763 32', city: 'Lhotov' },
    },
    {
      shape: 'dashes in place of a text as no text',
      sidlo: { nazevObce: 'Lhotov', psc: 76332, textovaAdresa: '---' },
      expected: { street: '', zip: '763 32', city: 'Lhotov' },
    },
    {
      shape: 'the address supplement when neither a street nor a number is known',
      sidlo: { nazevUlice: '---', doplnekAdresy: 'areál Smyšlený mlýn', nazevObce: 'Lhotov', psc: 76332 },
      expected: { street: 'areál Smyšlený mlýn', zip: '763 32', city: 'Lhotov', unsplit: true },
    },
    {
      shape: 'a whole address in the supplement, with dashes in place of the town',
      sidlo: { nazevObce: '---', doplnekAdresy: 'Smyšlená 12, Lhotov' },
      expected: { street: 'Smyšlená 12, Lhotov', zip: '', city: '', unsplit: true },
    },
    {
      shape: 'a street without a number, not replaced by the address supplement',
      sidlo: { nazevUlice: 'Smyšlená', doplnekAdresy: 'budova B', nazevObce: 'Lhotov', psc: 76332 },
      expected: { street: 'Smyšlená', zip: '763 32', city: 'Lhotov' },
    },
    {
      shape: 'a text in an order that cannot be split, less its PSČ',
      sidlo: { textovaAdresa: 'Lhotov, Smyšlená 12, PSČ 76332' },
      expected: { street: 'Lhotov, Smyšlená 12', zip: '763 32', city: '', unsplit: true },
    },
    {
      shape: 'a text in an order that cannot be split, less its PSČ with a space',
      sidlo: { textovaAdresa: 'Lhotov, Smyšlená 12, PSČ 763 32' },
      expected: { street: 'Lhotov, Smyšlená 12', zip: '763 32', city: '', unsplit: true },
    },
    {
      shape: 'a street that only a text that cannot be split has, beside the known town and PSČ',
      sidlo: { nazevObce: 'Lhotov', psc: 76332, textovaAdresa: 'Lhotov, Smyšlená 12' },
      expected: { street: 'Lhotov, Smyšlená 12', zip: '763 32', city: 'Lhotov', unsplit: true },
    },
    {
      shape: 'a known street, not replaced by a text that cannot be split',
      sidlo: { nazevUlice: 'Smyšlená', nazevObce: 'Lhotov', psc: 76332, textovaAdresa: 'Lhotov, Smyšlená' },
      expected: { street: 'Smyšlená', zip: '763 32', city: 'Lhotov' },
    },
    {
      shape: 'the PSČ of a text that otherwise only repeats the town',
      sidlo: { nazevObce: 'Lhotov', textovaAdresa: 'Lhotov, PSČ 76332' },
      expected: { street: '', zip: '763 32', city: 'Lhotov' },
    },
    {
      shape: 'a Prague district alone, repeated in the text',
      sidlo: { nazevMestskehoObvodu: 'Praha 4', nazevObce: 'Praha', textovaAdresa: 'Praha 4' },
      expected: { street: '', zip: '', city: 'Praha 4' },
    },
    {
      shape: 'a Prague district alone, when the text names only Praha',
      sidlo: { nazevMestskehoObvodu: 'Praha 4', nazevObce: 'Praha', textovaAdresa: 'Praha' },
      expected: { street: '', zip: '', city: 'Praha 4' },
    },
  ])('reads $shape', ({ sidlo, expected }) => {
    // Only free text that could not be split is flagged.
    expect(parseAresAddress(sidlo)).toEqual({ unsplit: false, ...expected });
  });
});
