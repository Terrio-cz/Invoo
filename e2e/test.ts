import { test as base, type BrowserContext, type Page } from '@playwright/test';

export { expect } from '@playwright/test';

/** Dates, invoice numbers and due states must not depend on the day the suite runs. */
export function fixClock(context: BrowserContext): Promise<void> {
  return context.clock.setFixedTime(new Date('2026-09-02T10:00:00+02:00'));
}

/**
 * Stops the page's timers, so that a flight stays in the air and a message on the page however slow the machine is;
 * `runFor` or `resume` lets them go on.
 */
export async function holdClock(page: Page): Promise<void> {
  const now = await page.evaluate(() => Date.now());
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 1000);
}

/**
 * Takes the 3D graphics away from the app, which then shows its flat picture. The test browser draws WebGL in software
 * and without pause, which starves the tests beside it. With `drawing` the app may draw, in software too.
 */
function setDrawing(drawing: boolean): void {
  // eslint-disable-next-line @typescript-eslint/unbound-method
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: object) {
    if (kind !== 'webgl2') return original.call(this, kind, options);
    return drawing ? original.call(this, kind, { ...options, failIfMajorPerformanceCaveat: false }) : null;
  } as typeof original;
}

/** What every context of a test gets, also one made with `browser.newContext`. */
export async function prepareContext(context: BrowserContext, sheet3d = false): Promise<void> {
  await fixClock(context);
  await context.addInitScript(setDrawing, sheet3d);
}

export const test = base.extend<{ sheet3d: boolean }>({
  /** On for the tests of the drawn sheet and its flight. */
  sheet3d: [false, { option: true }],
  context: async ({ context, sheet3d }, use) => {
    await prepareContext(context, sheet3d);
    await use(context);
  },
});
