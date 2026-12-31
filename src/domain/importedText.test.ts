import { describe, expect, it } from 'vitest';
import { cleanText, cutText } from './importedText';

describe('cleanText', () => {
  it.each([
    ['line breaks and tabs', ' První\r\n\tdruhý\u2028třetí ', 'První druhý třetí'],
    ['characters that turn the direction of text', 'Firma \u202eorp.s\u202c a.s.', 'Firma orp.s a.s.'],
    ['zero-width characters', 'No\u200bvák\ufeff', 'Novák'],
    ['a letter written as two characters', 'C\u030capek', 'Čapek'],
    // Marks below (0323) sort before marks above (0301), and only 30 of the 10 000 stay.
    [
      'a letter under thousands of marks',
      `q${'\u0301\u0323'.repeat(5_000)}`,
      `q${'\u0323'.repeat(15)}${'\u0301'.repeat(15)}`,
    ],
    ['no-break spaces', '110\u00a000', '110 00'],
  ])('cleans %s', (_, text, clean) => {
    expect(cleanText(text)).toBe(clean);
  });
});

describe('cutText', () => {
  it('never leaves half of a character at the cut', () => {
    expect(cutText('ab😀', 3)).toBe('ab');
  });
});
