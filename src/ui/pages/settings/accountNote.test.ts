import { describe, expect, it } from 'vitest';
import { accountNote } from './accountNote';

const parts = (accountPrefix: string, accountNumber: string, bankCode: string) => ({
  accountPrefix,
  accountNumber,
  bankCode,
});
const STORED = parts('19', '2000145399', '0800');
const MISSING = 'Doplň číslo účtu, ať se na faktuře objeví QR platba.';

describe('accountNote', () => {
  it('names the bank and the IBAN of a valid account', () => {
    expect(accountNote(STORED, parts('', '', ''), false)).toEqual({
      tone: 'valid',
      text: 'Česká spořitelna. QR platba na faktuře je připravená. IBAN CZ65 0800 0000 1920 0014 5399',
    });
  });

  it('asks for the account while there is none', () => {
    expect(accountNote(parts('', '', ''), STORED, true)).toEqual({ tone: 'plain', text: MISSING });
  });

  it.each([
    ['says nothing of a problem in a text still being written', false, { tone: 'plain', text: MISSING }],
    [
      'reports the problem of a finished text',
      true,
      { tone: 'error', text: 'V čísle účtu je nejspíš překlep. Zkontroluj ho podle výpisu z banky.' },
    ],
  ])('%s', (_, judged, note) => {
    expect(accountNote(parts('', '2000145398/0800', ''), STORED, judged)).toEqual(note);
  });

  it.each([
    [
      'a bank that left the list, whose QR code goes on working',
      parts('', '2000145399', '9999'),
      {
        tone: 'plain',
        text: 'Kód banky 9999 už v seznamu bank není. QR platba na faktuře zůstává, ale radši si účet ověř.',
      },
    ],
    [
      'no bank',
      parts('', '2000145399', ''),
      {
        tone: 'plain',
        text: 'Chybí kód banky. Za číslo účtu dopiš lomítko a čtyři číslice, najdeš je ve svém bankovnictví.',
      },
    ],
    [
      'a number that fails its check',
      parts('', '2000145398', '0800'),
      { tone: 'error', text: 'V čísle účtu je nejspíš překlep. Zkontroluj ho podle výpisu z banky.' },
    ],
  ])('tells of an account stored earlier with %s', (_, stored, note) => {
    expect(accountNote(stored, stored, true)).toEqual(note);
  });
});
