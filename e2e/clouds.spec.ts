import type { Page } from '@playwright/test';
import { restoreBackup } from './forms';
import { largestBackup } from './largestBackup';
import { listPage } from './listPage';
import { expect, test } from './test';

const SIZES = [360, 768, 1280, 1920, 2560, 3840].flatMap((width) => [600, 1000].map((height) => ({ width, height })));

/** Which layers end inside the window or lose their top, and whether the page is wider than the window. */
function cuts(page: Page, clouds: string): Promise<string[]> {
  return page.evaluate(async (selector) => {
    // Scroll-driven animations take their place in the next frame.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const width = document.documentElement.clientWidth;
    const layers = [...document.querySelectorAll(`${selector} svg.clouds__layer`)];
    const found = layers.flatMap((svg, index) => {
      const box = svg.getBoundingClientRect();
      const drawn = svg.querySelector('path')!.getBoundingClientRect();
      const left = Math.max(box.left, drawn.left);
      const right = Math.min(box.right, drawn.right);
      return [
        ...(drawn.top < box.top - 0.5 ? [`layer ${index + 1}: top cut by ${Math.round(box.top - drawn.top)}`] : []),
        ...(left > 0.5 ? [`layer ${index + 1}: begins at ${Math.round(left)}`] : []),
        ...(right < width - 0.5 ? [`layer ${index + 1}: ends ${Math.round(width - right)} before the edge`] : []),
      ];
    });
    if (layers.length === 0) found.push('no clouds');
    if (document.documentElement.scrollWidth > width) found.push('the page is wider than the window');
    return found;
  }, clouds);
}

/** Looks at the clouds of a section as it comes into the window and with its end at the bottom of it. */
async function cutsWhileScrolling(page: Page, section: string, clouds: string): Promise<string[]> {
  const found: string[] = [];
  await expect(page.locator(clouds)).toBeAttached();
  for (const part of [0.15, 1]) {
    await page.evaluate(
      ([selector, shown]) => {
        const box = document.querySelector(selector)!.getBoundingClientRect();
        window.scrollTo({ top: box.bottom + window.scrollY - window.innerHeight * shown, behavior: 'instant' });
      },
      [section, part] as const,
    );
    found.push(...(await cuts(page, clouds)).map((cut) => `${section} at ${part}: ${cut}`));
  }
  return found;
}

test('the clouds of the landing are whole at every size of the window, also while they drift', async ({ page }) => {
  await page.goto('./');
  const found: string[] = [];
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const section of ['.night', '.cta']) {
      const cut = await cutsWhileScrolling(page, section, `${section} .clouds`);
      found.push(...cut.map((line) => `${size.width}x${size.height} ${line}`));
    }
  }
  expect(found).toEqual([]);
});

test('the clouds of the overview and of an invoice are whole at every size of the window', async ({ page }) => {
  await page.goto('./');
  await restoreBackup(page, largestBackup('invoo'));
  const found: string[] = [];
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.goto('./#faktury');
    const overview = await cutsWhileScrolling(page, '.board', '.board .clouds');
    await listPage.openAnyInvoice(page).click();
    await expect(page.locator('.desk__clouds')).toBeAttached();
    const detail = await cutsWhileScrolling(page, '.desk__clouds', '.desk__clouds');
    found.push(...[...overview, ...detail].map((line) => `${size.width}x${size.height} ${line}`));
  }
  expect(found).toEqual([]);
});

test.describe('the clouds of the story', () => {
  test.use({ sheet3d: true });

  test('are whole in a wide window that is low', async ({ page }) => {
    await page.goto('./');
    const found: string[] = [];
    for (const size of [
      { width: 1280, height: 600 },
      { width: 3840, height: 600 },
      { width: 3840, height: 1000 },
    ]) {
      await page.setViewportSize(size);
      const cut = await cuts(page, '.story__scene .clouds');
      found.push(...cut.map((line) => `${size.width}x${size.height} ${line}`));
    }
    expect(found).toEqual([]);
  });
});
