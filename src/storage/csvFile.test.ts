import { describe, expect, it } from 'vitest';
import { readCsvText } from './csvFile';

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
