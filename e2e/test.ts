import { test as base, type BrowserContext } from '@playwright/test';

export { expect } from '@playwright/test';

/** Dates, invoice numbers and due states must not depend on the day the suite runs. */
export function fixClock(context: BrowserContext): Promise<void> {
  return context.clock.setFixedTime(new Date('2026-09-02T10:00:00+02:00'));
}

export const test = base.extend({
  context: async ({ context }, use) => {
    await fixClock(context);
    await use(context);
  },
});
