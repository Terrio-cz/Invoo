import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Unbroken } from './Unbroken';

const number = (text: string) => `<span class="linked-file__number">${text}</span>`;

describe('Unbroken', () => {
  it.each([
    ['an invoice number', 'faktura 2026-09-001 z 02. 09. 2026', `faktura ${number('2026-09-001')} z 02. 09. 2026`],
    ['a number with its punctuation', '(2026-09-001, FV-7)', `${number('(2026-09-001,')} ${number('FV-7)')}`],
    ['no word without a digit', 'soubor invoo-data.json', 'soubor invoo-data.json'],
    [
      'no word too long for a narrow screen',
      'soubor faktury-2026-zaloha-ucetni.json',
      'soubor faktury-2026-zaloha-ucetni.json',
    ],
  ])('keeps %s on one line', (_case, text, expected) => {
    expect(renderToStaticMarkup(<Unbroken text={text} />)).toBe(expected);
  });
});
