import { expect, type Page } from '@playwright/test';

/** The invoice on screen printed with the page size and margins of the print CSS must be exactly one A4 page. */
export async function expectOneA4Page(page: Page): Promise<void> {
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  // Page objects (`/Type /Page`), not the page tree (`/Type /Pages`). Chromium writes them uncompressed.
  expect(pdf.match(/\/Type\s*\/Page(?![A-Za-z])/g) ?? []).toHaveLength(1);
  const box = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(pdf);
  expect(Number(box?.[1])).toBeCloseTo(595, 0);
  expect(Number(box?.[2])).toBeCloseTo(842, 0);
}
