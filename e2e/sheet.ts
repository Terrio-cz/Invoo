import type { Page } from '@playwright/test';
import { expect } from './test';

/** Phones held upright, where the words have the upper part of the screen and the sheet the lower one. */
export const HELD_UPRIGHT = [
  [320, 640],
  [360, 800],
  [390, 844],
  [430, 740],
] as const;

/** The first row of the window the drawn sheet covers; its shadow is too faint to count. -1: none yet. */
function sheetTop(page: Page): Promise<number> {
  return page.locator('.story__scene canvas').evaluate(
    (canvas: HTMLCanvasElement) =>
      new Promise<number>((resolve) => {
        // Read in the frame that drew it: the drawing buffer is gone afterwards.
        requestAnimationFrame(() => {
          const copy = document.createElement('canvas');
          copy.width = canvas.width;
          copy.height = canvas.height;
          const context = copy.getContext('2d')!;
          context.drawImage(canvas, 0, 0);
          const { data } = context.getImageData(0, 0, copy.width, copy.height);
          const first = data.findIndex((value, at) => at % 4 === 3 && value > 200);
          const row = first < 0 ? -1 : Math.floor(first / 4 / copy.width);
          const box = canvas.getBoundingClientRect();
          resolve(row < 0 ? -1 : box.top + (row * box.height) / canvas.height);
        });
      }),
  );
}

export async function expectSheetUnderText(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  const words = (await page.locator('.hero__points').boundingBox())!;
  await expect.poll(() => sheetTop(page)).toBeGreaterThan(words.y + words.height);
}
