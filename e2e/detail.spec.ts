import type { Page } from '@playwright/test';
import { detailPage } from './detailPage';
import { restoreBackup } from './forms';
import { largestBackup } from './largestBackup';
import { listPage } from './listPage';
import { expect, test } from './test';

interface StoredInvoice {
  dueDate: string;
  issueDate: string;
  sentAt: string | null;
  customer: { name: string };
  supplier: { bankAccount: string; vatPayer: boolean };
  items: { quantity: string; unitPriceCents: number; vatRate: number }[];
}

/** A restored invoice, not sent yet, opened; `change` edits it before the restore. */
async function openInvoice(page: Page, change: (invoice: StoredInvoice) => void = () => {}): Promise<void> {
  const backup = largestBackup('invoo');
  const data = JSON.parse(backup.buffer.toString()) as { invoices: StoredInvoice[] };
  data.invoices[0]!.sentAt = null;
  change(data.invoices[0]!);
  await page.goto('./');
  await restoreBackup(page, { ...backup, buffer: Buffer.from(JSON.stringify(data)) });
  await listPage.open(page);
  await listPage.openAnyInvoice(page).click();
  await expect(detailPage.paper(page, '2026-09-001')).toBeVisible();
}

const overdue = (invoice: StoredInvoice) => {
  Object.assign(invoice, { issueDate: '2026-08-03', dueDate: '2026-08-17', sentAt: '2026-08-03' });
};

const FLIGHT_CODE = '**/assets/FlightScene-*.js';

/** Opens the invoice and waits for the flight's code, fetched ahead, so that a click finds it at hand. */
async function openReadyToFly(page: Page): Promise<void> {
  const fetched = page.waitForResponse(FLIGHT_CODE);
  await openInvoice(page);
  await (await fetched).finished();
}

/** Stops the page's timers, so that a flight stays in the air however slow the machine is; `runFor` lets it land. */
async function holdClock(page: Page): Promise<void> {
  const now = await page.evaluate(() => Date.now());
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 1000);
}

const sentButton = (page: Page) => page.getByRole('button', { name: 'Odesláno' });
const flight = (page: Page) => page.locator('.flight-overlay');
const headline = (page: Page) => page.getByRole('heading', { level: 1 });
const paperOpacity = (page: Page) =>
  page.getByRole('article').evaluate((paper) => getComputedStyle(paper.closest('.paper-wrap')!.parentElement!).opacity);

for (const width of [320, 360]) {
  test(`a very long amount and customer are readable whole at ${width} px`, async ({ page }) => {
    await openInvoice(page, (invoice) => {
      invoice.sentAt = '2026-09-02';
      invoice.customer.name = 'x'.repeat(200);
      invoice.supplier.vatPayer = false;
      invoice.items = [{ ...invoice.items[0]!, quantity: '1', unitPriceCents: 99_999_999_999, vatRate: 0 }];
    });
    await page.setViewportSize({ width, height: 700 });
    await expect(headline(page)).toHaveText(/^Na cestě je 999\s999\s999,99\sKč$/);
    const amount = await detailPage.total(page).evaluate((element) => {
      const rects = [...element.getClientRects()];
      return { lines: rects.length, left: rects[0]!.left, right: rects[0]!.right };
    });
    expect(amount.lines).toBe(1);
    expect(amount.left).toBeGreaterThanOrEqual(0);
    expect(amount.right).toBeLessThanOrEqual(width);
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await expect.poll(sideways).toBeLessThanOrEqual(0);
  });
}

test('a missing account is said beside the button that opens the e-mail', async ({ page }) => {
  await openInvoice(page, (invoice) => {
    overdue(invoice);
    invoice.supplier.bankAccount = '';
  });
  const mail = page.getByRole('link', { name: 'Napsat připomínku' });
  await expect(mail).toHaveAttribute('href', /^mailto:\?subject=/);
  await expect(mail).toHaveAccessibleDescription(/chybí účet nebo variabilní symbol/);
});

test('a complete reminder carries no warning', async ({ page }) => {
  await openInvoice(page, overdue);
  await expect(page.getByRole('link', { name: 'Napsat připomínku' })).toHaveAccessibleDescription('');
  await expect(page.getByText(/chybí účet nebo variabilní symbol/)).toHaveCount(0);
});

test.describe('the focus through the flight', () => {
  test.use({ sheet3d: true });

  test('the headline takes the focus when the pressed button leaves, and keeps it through the flight', async ({
    page,
  }) => {
    await openReadyToFly(page);
    await holdClock(page);
    await sentButton(page).press('Enter');
    await expect(headline(page)).toBeFocused();
    await expect(flight(page)).toHaveCount(1);
    await page.clock.runFor(4000);
    await expect(flight(page)).toHaveCount(0);
    await expect(headline(page)).toBeFocused();
    await page.clock.resume();

    await detailPage.markPaid(page).press('Enter');
    await expect(headline(page)).toBeFocused();

    // A repeated Enter on the focused headline must not undo or repeat anything.
    await page.getByRole('button', { name: 'Vrátit mezi nezaplacené' }).press('Enter');
    await expect(headline(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(headline(page)).toHaveText(/^Na cestě je/);
  });
});

test('a refused date correction leaves the focus on the headline', async ({ page }) => {
  await openInvoice(page);
  await detailPage.markPaid(page).click();
  await detailPage.changePaidDate(page).click();
  await detailPage.paidDate(page).fill('2026-08-28');
  // The stored mark goes away with no storage event, as when another tab's change has not arrived yet.
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      const value = localStorage.getItem(key)!;
      if (value.includes('"paid":true')) {
        localStorage.setItem(
          key,
          value.replace('"paid":true', '"paid":false').replace(/"paidAt":"[^"]+"/, '"paidAt":null'),
        );
      }
    }
  });
  await detailPage.saveDate(page).click();
  await expect(headline(page)).toBeFocused();
  await expect(detailPage.paidDate(page)).toHaveCount(0);
});

test.describe('the flight and the paper', () => {
  test.use({ sheet3d: true });

  test('the paper is hidden only while the sheet is in the air', async ({ page }) => {
    await openReadyToFly(page);
    await holdClock(page);
    await sentButton(page).click();
    await expect(flight(page)).toHaveCount(1);
    expect(await paperOpacity(page)).toBe('0');

    // Printing in the middle of a flight gives the whole paper.
    await page.emulateMedia({ media: 'print' });
    await expect(flight(page)).toBeHidden();
    expect(await paperOpacity(page)).toBe('1');
    await page.emulateMedia({ media: null });

    await page.clock.runFor(4000);
    await expect(flight(page)).toHaveCount(0);
    await expect.poll(() => paperOpacity(page)).toBe('1');
  });

  test('an undone mark ends its flight and the paper is whole', async ({ page }) => {
    await openReadyToFly(page);
    await sentButton(page).click();
    await detailPage.markPaid(page).click();
    await page.getByRole('button', { name: 'Vrátit mezi nezaplacené' }).click();
    await expect(flight(page)).toHaveCount(0);
    await expect.poll(() => paperOpacity(page)).toBe('1');
  });

  test('a hidden tab ends the flight and the paper is whole', async ({ page }) => {
    await openReadyToFly(page);
    await holdClock(page);
    await sentButton(page).click();
    await expect(flight(page)).toHaveCount(1);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(flight(page)).toHaveCount(0);
    await expect.poll(() => paperOpacity(page)).toBe('1');
  });

  test('slow frames do not cut the flight off in mid-air', async ({ page }) => {
    await openReadyToFly(page);
    await holdClock(page);
    await page.evaluate(() => {
      // A frame a second, as a very slow machine draws.
      window.requestAnimationFrame = (draw) => window.setTimeout(() => draw(performance.now()), 1000);
      window.cancelAnimationFrame = (id) => window.clearTimeout(id);
    });
    await sentButton(page).click();
    await expect(flight(page)).toHaveCount(1);
    await page.clock.runFor(6000);
    await expect(flight(page)).toHaveCount(1);
  });

  test('leaving the page ends the flight', async ({ page }) => {
    await openReadyToFly(page);
    await sentButton(page).click();
    await expect(flight(page)).toHaveCount(1);
    await detailPage.allInvoices(page).click();
    await expect(flight(page)).toHaveCount(0);
  });
});

test.describe('without motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' }, sheet3d: true });

  test('nothing flies, the paper stays and the focus follows', async ({ page }) => {
    await openInvoice(page);
    expect(await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')))).toBe(true);
    await sentButton(page).press('Enter');
    await expect(headline(page)).toBeFocused();
    await expect(flight(page)).toHaveCount(0);
    expect(await paperOpacity(page)).toBe('1');
    await detailPage.markPaid(page).press('Enter');
    await expect(headline(page)).toBeFocused();
    await expect(flight(page)).toHaveCount(0);
    expect(await paperOpacity(page)).toBe('1');
  });
});

test('without 3D nothing flies and the paper stays', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await openInvoice(page);
  await sentButton(page).click();
  await expect(headline(page)).toHaveText(/^Na cestě je/);
  await expect(flight(page)).toHaveCount(0);
  expect(await paperOpacity(page)).toBe('1');
});

test.describe('when the ISDOC writer does not load', () => {
  test.use({ serviceWorkers: 'block' });

  test('the page says that no file was made', async ({ page }) => {
    await page.route('**/assets/isdoc-*.js', (route) => route.abort());
    await openInvoice(page, (invoice) => {
      invoice.sentAt = '2026-09-02';
    });
    await page.getByRole('button', { name: 'Stáhnout ISDOC' }).click();
    await expect(page.getByRole('alert')).toHaveText('Soubor se nepodařilo vytvořit. Obnov stránku a zkus to znovu.');
  });
});

test.describe('when the flight does not load', () => {
  test.use({ serviceWorkers: 'block', sheet3d: true });

  test('the paper is there', async ({ page }) => {
    await page.route(FLIGHT_CODE, (route) => route.abort());
    await openInvoice(page);
    const asked = page.waitForRequest(FLIGHT_CODE);
    await sentButton(page).click();
    await asked;
    await expect(page.locator('.is-flying')).toHaveCount(0);
    await expect(flight(page)).toHaveCount(0);
    expect(await paperOpacity(page)).toBe('1');
  });
});

test.describe('when the flight comes late', () => {
  test.use({ serviceWorkers: 'block', sheet3d: true });

  test('it is fetched before any click, and a late one is dropped', async ({ page }) => {
    let deliver = () => {};
    const held = new Promise<void>((resolve) => (deliver = resolve));
    await page.route(FLIGHT_CODE, async (route) => {
      await held;
      await route.continue();
    });
    const asked = page.waitForRequest(FLIGHT_CODE);
    await openInvoice(page);
    await asked;
    await sentButton(page).click();
    // The chunk is still on its way: the page stops waiting for it.
    await expect(page.locator('.is-flying')).toHaveCount(0);
    const arrived = page.waitForResponse(FLIGHT_CODE);
    deliver();
    await arrived;
    await expect(flight(page)).toHaveCount(0);
    expect(await paperOpacity(page)).toBe('1');
  });
});

test('on a phone a paid invoice has its buttons in three rows, in the order they are read', async ({ page }) => {
  await openInvoice(page);
  await detailPage.markPaid(page).click();
  await page.setViewportSize({ width: 360, height: 800 });
  const buttons = [
    detailPage.download(page),
    detailPage.edit(page),
    detailPage.duplicate(page),
    detailPage.remove(page),
    detailPage.unpay(page),
  ];
  const boxes = await Promise.all(buttons.map(async (button) => (await button.boundingBox())!));
  const [pdf, edit, copy, remove, unpay] = [boxes[0]!, boxes[1]!, boxes[2]!, boxes[3]!, boxes[4]!];
  expect([edit.y, remove.y]).toEqual([pdf.y, copy.y]);
  expect(copy.y).toBeGreaterThan(pdf.y);
  expect(unpay.y).toBeGreaterThan(copy.y);
  expect(unpay.width).toBeCloseTo(edit.x + edit.width - pdf.x, 0);
  const inDom = await page
    .locator('.case__more')
    .evaluate((more) => [...more.children].map((child) => child.textContent));
  expect(inDom).toEqual(['Stáhnout PDF', 'Upravit', 'Kopírovat', 'Smazat', 'Vrátit mezi nezaplacené']);
});

test.describe('the flight of somebody who saves data', () => {
  test.use({ sheet3d: true });

  test('nothing is fetched ahead for somebody who saves data', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
    const asked: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/FlightScene-')) asked.push(request.url());
    });
    await openInvoice(page);
    // Idle callbacks run in the order they were asked for, so the page's own has had its turn.
    await page.evaluate(() => new Promise((resolve) => requestIdleCallback(resolve)));
    expect(asked).toEqual([]);
    // The click itself still fetches it.
    await sentButton(page).click();
    await expect.poll(() => asked.length).toBe(1);
  });
});

test('deleting the invoice goes to the list without passing through "not found"', async ({ page }) => {
  await openInvoice(page);
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('h1')?.textContent?.includes('nenašel')) document.body.dataset.flashed = 'yes';
    }).observe(document.body, { childList: true, subtree: true });
  });
  page.once('dialog', (dialog) => void dialog.accept());
  await detailPage.remove(page).click();
  await expect(detailPage.paper(page, '2026-09-001')).toHaveCount(0);
  await expect(page.locator('h1')).toBeFocused();
  await expect(page.locator('body')).not.toHaveAttribute('data-flashed', 'yes');
});
