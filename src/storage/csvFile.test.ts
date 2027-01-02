import { describe, expect, it } from 'vitest';
import { readCsvText, readCustomerCsvText } from './csvFile';

const file = (...bytes: number[]) => new Blob([new Uint8Array(bytes)]);

describe('readCsvText', () => {
  it('reads Czech letters', async () => {
    await expect(readCsvText(new Blob(['Žluťoučký kůň']))).resolves.toBe('Žluťoučký kůň');
  });

  it.each([
    // "Kůň" as Czech Windows programs save it.
    ['windows-1250', file(0x4b, 0xf9, 0xf2)],
    ['UTF-16', file(0xff, 0xfe, 0x4b, 0x00)],
  ])('refuses a file in %s instead of garbling its names', async (_, blob) => {
    await expect(readCsvText(blob)).rejects.toThrow('Soubor nejde správně přečíst, nejspíš ho uložil jiný program');
  });

  it('refuses a file over 10 MB', async () => {
    await expect(readCsvText(new Blob([new Uint8Array(10 * 1024 * 1024 + 1)]))).rejects.toThrow(
      'Soubor je příliš velký (nejvýš 10 MB).',
    );
  });
});

describe('readCustomerCsvText', () => {
  it('reads what the Czech Excel saves and says that the letters were guessed', async () => {
    await expect(readCustomerCsvText(file(0x4b, 0xf9, 0xf2, 0x3b, 0x8a, 0x9e))).resolves.toEqual({
      text: 'Kůň;Šž',
      guessed: true,
    });
  });

  it('reads UTF-8 without a doubt', async () => {
    await expect(readCustomerCsvText(new Blob(['Žluťoučký kůň']))).resolves.toEqual({
      text: 'Žluťoučký kůň',
      guessed: false,
    });
  });

  it.each([
    ['an .xlsx', file(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00), 'Tohle je sešit Excelu. Otevři ho v Excelu,'],
    ['an .xls', file(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1), 'Tohle je sešit Excelu. Otevři ho v Excelu,'],
    // "Kü" in code page 852, whose ü is a byte windows-1250 has no letter for.
    ['a file in an older encoding', file(0x4b, 0x81), 'Soubor nejde správně přečíst. Otevři ho v Excelu,'],
    ['UTF-16', file(0xff, 0xfe, 0x4b, 0x00), 'Soubor nejde správně přečíst. Otevři ho v Excelu,'],
  ])('refuses %s with what to do in Excel', async (_, blob, message) => {
    await expect(readCustomerCsvText(blob)).rejects.toThrow(`${message} dej Uložit jako a vyber typ CSV UTF-8.`);
  });

  it('refuses a file over 10 MB without advice about years', async () => {
    await expect(readCustomerCsvText(new Blob([new Uint8Array(10 * 1024 * 1024 + 1)]))).rejects.toThrow(
      /^Soubor je příliš velký \(nejvýš 10 MB\)\. Vyber menší soubor\.$/,
    );
  });
});
