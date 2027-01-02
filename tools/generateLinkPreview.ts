import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const source = join(import.meta.dirname, 'linkPreview', 'linkPreview.html');
const target = join(import.meta.dirname, '..', 'public', 'link-preview.png');

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(source).href);
  // Rejects when a face does not load, so a picture in a fallback font is never written.
  await page.evaluate('Promise.all([...document.fonts].map((face) => face.load()))');
  await page.screenshot({ path: target });
} finally {
  await browser.close();
}
