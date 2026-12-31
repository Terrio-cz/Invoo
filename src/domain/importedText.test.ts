import { describe, expect, it } from 'vitest';
import { cleanText, cutText } from './importedText';

describe('cleanText', () => {
  it.each([
    ['line breaks and tabs', ' První\r\n\tdruhý\u2028třetí ', 'První druhý třetí'],
    ['characters that turn the direction of text', 'Firma \u202eorp.s\u202c a.s.', 'Firma orp.s a.s.'],
    ['zero-width characters', 'No\u200bvák\ufeff', 'Novák'],
    ['a letter written as two characters', 'C\u030capek', 'Čapek'],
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
