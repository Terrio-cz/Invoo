import type { Page } from '@playwright/test';
import { expect } from './test';

/** The two faces of the design arrived; a font the page's own rules refuse would leave the system's in silence. */
export async function expectDesignFonts(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(async () => {
        await document.fonts.ready;
        const faces = [...document.fonts].filter((face) => face.status !== 'unloaded');
        return [...new Set(faces.map((face) => `${face.family.replaceAll('"', '')}: ${face.status}`))].sort();
      }),
    )
    .toEqual(['Gabarito Invoo: loaded', 'Onest Invoo: loaded']);
}
