import { describe, expect, it } from 'vitest';
import { endsWithLegalForm, isLegalForm } from './legalForm';

describe('isLegalForm', () => {
  it.each([
    's.r.o.',
    ' spol. s r. o.',
    'as',
    'A.S.',
    'z.ú.',
    'p.o.',
    's.p.',
    'státní podnik',
    'Příspěvková organizace',
    'druzstvo',
    'SE',
    'v likvidaci',
    's.r.o. v likvidaci',
    'a.s., v likvidaci',
  ])('takes %j for a legal form', (cell) => {
    expect(isLegalForm(cell)).toBe(true);
  });

  it.each(['se', 'Se', 'Praha', 'likvidaci', 's.r.o. Praha', 'Ukázka s.r.o.', ' '])(
    'takes %j for no legal form',
    (cell) => {
      expect(isLegalForm(cell)).toBe(false);
    },
  );
});

describe('endsWithLegalForm', () => {
  it.each([
    'Ukázka s.r.o.',
    'Ukázka sro',
    'Ukázka, a. s.',
    'Ukázka SE',
    'Bytové družstvo',
    'Škola Lhota, příspěvková organizace',
    'Lesy, s.p.',
    'Vzor, z.ú.',
    'Ukázka a.s. v likvidaci',
    'Ukázka v likvidaci',
  ])('finds a legal form at the end of %j', (text) => {
    expect(endsWithLegalForm(text)).toBe(true);
  });

  it.each(['Počet ks', 'Známe se', 'Jméno po', 'Also known as', 'Kód', 's.r.o.', 'Ukázka s.r.o. Praha'])(
    'finds none at the end of %j',
    (text) => {
      expect(endsWithLegalForm(text)).toBe(false);
    },
  );
});
