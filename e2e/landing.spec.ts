import type { Page } from '@playwright/test';
import { EXAMPLE_QR } from '../src/ui/exampleQr';
import { qrMatrix } from '../src/ui/qrMatrix';
import { baselineOffsets } from './baselines';
import { detailPage } from './detailPage';
import { editor, saveInvoice, saveSupplier } from './forms';
import { expectSheetUnderText, HELD_UPRIGHT } from './sheet';
import { expect, test } from './test';

const hero = {
  customer: (page: Page) => page.getByRole('textbox', { name: 'Komu fakturuješ', exact: true }),
  price: (page: Page) => page.getByRole('textbox', { name: /^Kolik korun/ }),
  description: (page: Page) => page.getByRole('textbox', { name: 'Za co fakturuješ', exact: true }),
  submit: (page: Page) => page.getByRole('button', { name: /^(Vystavit|Dokončit) fakturu$/ }),
  question: (page: Page) => page.getByRole('group', { name: /^Máš rozepsanou fakturu/ }),
  /** The flat invoice beside the sentence; a picture, so it has no role of its own. */
  flat: (page: Page) => page.locator('.story__flat'),
  canvas: (page: Page) => page.locator('.story__scene canvas'),
};

async function write(page: Page, customer: string, price: string, description: string): Promise<void> {
  await hero.customer(page).fill(customer);
  await hero.price(page).fill(price);
  await hero.description(page).fill(description);
}

/** The browser of somebody without usable 3D graphics, whatever the machine under the tests has. */
async function withoutDrawing(page: Page): Promise<void> {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
}

test('without 3D and view transitions the landing shows the invoice and the sentence becomes one', async ({ page }) => {
  await withoutDrawing(page);
  await page.addInitScript(() => {
    delete (Document.prototype as { startViewTransition?: unknown }).startViewTransition;
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(hero.flat(page)).toContainText('Kavárna Smyšlenka');

  await write(page, 'Odběratel Test a.s.', '8 500', 'Návrh letáku');
  await expect(hero.flat(page)).toContainText('8 500,00 Kč');
  await hero.submit(page).click();

  await expect(editor.customerName(page)).toHaveValue('Odběratel Test a.s.');
  await expect(editor.price(page)).toHaveValue(/^8\s500$/);
  await expect(editor.description(page)).toHaveValue('Návrh letáku');
  await saveSupplier(page);
  await page.goto('./#nova-faktura');
  await editor.openCustomer(page);
  await editor.street(page).fill('Testovací 5');
  await editor.zip(page).fill('110 00');
  await editor.city(page).fill('Praha');
  await saveInvoice(page);
  await expect(detailPage.paper(page, '2026-09-001')).toContainText('8 500,00 Kč');
});

test('a sentence never replaces a written draft without asking, and both answers hold after a reload', async ({
  page,
}) => {
  await page.goto('./');
  await write(page, 'První s.r.o.', '100', 'první práce');
  await hero.submit(page).click();
  await expect(editor.description(page)).toHaveValue('první práce');

  await page.goto('./#uvod');
  await write(page, 'Druhý s.r.o.', '200', 'druhá práce');
  await hero.submit(page).click();
  await expect(hero.question(page)).toHaveAccessibleName('Máš rozepsanou fakturu pro První s.r.o. Co s ní?');
  await expect(hero.question(page)).toBeFocused();
  // Nothing is written before the answer.
  await page.reload();
  await expect(hero.customer(page)).toHaveValue('Druhý s.r.o.');
  await expect(hero.price(page)).toHaveValue('200');
  await expect(hero.description(page)).toHaveValue('druhá práce');
  await page.goto('./#nova-faktura');
  await expect(editor.customerName(page)).toHaveValue('První s.r.o.');

  await page.goto('./#uvod');
  await hero.submit(page).click();
  await page.getByRole('button', { name: 'Otevřít rozepsanou' }).click();
  await expect(editor.description(page)).toHaveValue('první práce');

  // Going back, the unused sentence is still there.
  await page.getByRole('link', { name: 'Invoo, úvodní stránka' }).click();
  await expect(hero.description(page)).toHaveValue('druhá práce');
  await hero.submit(page).click();
  await page.getByRole('button', { name: 'Zahodit ji a začít touhle větou' }).click();
  await expect(editor.description(page)).toHaveValue('druhá práce');
  await page.reload();
  await expect(editor.customerName(page)).toHaveValue('Druhý s.r.o.');
  await expect(editor.price(page)).toHaveValue('200');
});

test('a draft with only a note takes the sentence without a question and keeps the note', async ({ page }) => {
  await page.goto('./#nova-faktura');
  await editor.openMore(page);
  await editor.note(page).fill('Děkuji za spolupráci.');
  await page.goto('./#uvod');
  await write(page, 'Zrnko s.r.o.', '300', 'káva');
  await hero.submit(page).click();
  await expect(editor.description(page)).toHaveValue('káva');
  await editor.openMore(page);
  await expect(editor.note(page)).toHaveValue('Děkuji za spolupráci.');
});

test('a price that cannot be read keeps the user at its field', async ({ page }) => {
  await page.goto('./');
  await write(page, 'Zrnko s.r.o.', 'tisíc', 'káva');
  await hero.submit(page).click();
  await expect(hero.price(page)).toBeFocused();
  await expect(hero.price(page)).toHaveValue('tisíc');
  await expect(page.getByRole('alert').filter({ hasText: 'Napiš částku číslem' })).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
});

test('a price that cannot be read keeps the user at its field also from the closing button', async ({ page }) => {
  await page.goto('./');
  await hero.price(page).fill('tisíc');
  await page.getByRole('link', { name: 'Vystavit fakturu' }).click();
  await expect(hero.price(page)).toBeFocused();
  await expect(hero.price(page)).toHaveValue('tisíc');
  expect(new URL(page.url()).hash).toBe('');
});

test('a VAT payer is told that the price is without VAT', async ({ page }) => {
  await page.goto('./');
  await saveSupplier(page, { dic: 'CZ90000005' });
  await page.goto('./#uvod');
  await expect(hero.price(page)).toHaveAccessibleName('Kolik korun bez DPH');
  await expect(page.getByRole('heading', { level: 1 }).locator('..')).toContainText('Kč bez DPH');
});

test.describe('the drawn sheet', () => {
  test.use({ sheet3d: true });

  test('the sheet is drawn, and gives way to the flat invoice when the browser takes the drawing away', async ({
    page,
  }) => {
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await page.goto('./');
    await expect(hero.canvas(page)).toHaveCount(1);
    await expect(hero.flat(page)).toHaveCount(0);
    await hero.canvas(page).evaluate((canvas: HTMLCanvasElement) => {
      canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext();
    });
    await expect(hero.flat(page)).toBeVisible();
    await expect(hero.canvas(page)).toHaveCount(0);
    await expect(page.locator('.story__sticky')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  for (const [width, height] of HELD_UPRIGHT) {
    test(`the drawn sheet begins under the words at ${width} x ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('./');
      await expectSheetUnderText(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
        0,
      );
    });
  }
});

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' }, sheet3d: true });

  test('shows the flat invoice and does not load the 3D sheet', async ({ page }) => {
    const scripts: string[] = [];
    page.on('request', (request) => scripts.push(request.url()));
    await page.goto('./');
    expect(await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')))).toBe(true);
    await expect(hero.flat(page)).toBeVisible();
    await page.getByRole('heading', { name: 'Zaplaceno' }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('heading', { name: 'Zaplaceno' })).toBeVisible();
    expect(scripts.filter((url) => url.includes('StoryScene'))).toEqual([]);
  });
});

test.describe('a part of the app that does not load', () => {
  // The worker would serve the file from its own cache.
  test.use({ serviceWorkers: 'block', sheet3d: true });

  test('leaves the flat invoice on the landing', async ({ page }) => {
    await page.route('**/assets/StoryScene-*.js', (route) => route.abort());
    const asked = page.waitForRequest('**/assets/StoryScene-*.js');
    await page.goto('./');
    await asked;
    await expect(hero.flat(page)).toBeVisible();
    await expect(hero.submit(page)).toBeVisible();
  });

  test('says so in the Fakturoid import', async ({ page }) => {
    await page.route('**/assets/FakturoidPicked-*.js', (route) => route.abort());
    await page.goto('./#nastaveni');
    const card = page.getByRole('region', { name: 'Import z Fakturoidu' });
    await card
      .getByLabel('Vybrat soubor z Fakturoidu')
      .setInputFiles({ name: 'export.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n') });
    await expect(card.getByRole('alert')).toHaveText('Import se nepodařilo načíst. Obnov stránku a zkus to znovu.');
  });
});

for (const { sheet3d, widths } of [
  { sheet3d: false, widths: [320, 360, 768, 1280] },
  { sheet3d: true, widths: [768, 1280] },
]) {
  test.describe(sheet3d ? 'beside the drawn sheet' : 'on the flat landing', () => {
    test.use({ sheet3d });
    for (const width of widths) {
      test(`the landing sentence keeps one line of text and the page its width at ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('./');
        if (sheet3d) await expect(hero.canvas(page)).toHaveCount(1);
        await page.evaluate(() => document.fonts.ready);
        const check = async () => {
          const offsets = await baselineOffsets(page);
          expect(offsets).toHaveLength(3);
          for (const offset of offsets) expect(Math.abs(offset)).toBeLessThanOrEqual(1.5);
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
          ).toBeLessThanOrEqual(0);
        };
        await check();
        await write(page, 'N'.repeat(120), '999 999 999,99', 'Vizuální identita a sazba výroční zprávy za celý rok');
        await check();
        if (width <= 768) {
          for (const field of [hero.customer(page), hero.price(page), hero.description(page)]) {
            expect((await field.boundingBox())!.height).toBeGreaterThanOrEqual(44);
          }
        }
      });
    }
  });
}

test.describe('the story on the drawn sheet', () => {
  test.use({ sheet3d: true });

  test('on an upright screen the words of a chapter stay below the header while it is read', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('./');
    await expect(hero.canvas(page)).toHaveCount(1);
    const heading = page.getByRole('heading', { name: 'Pošleš ji' });
    // The middle of the chapter, where its words have scrolled past the top if they do not stick.
    await heading.evaluate((element) => {
      const chapter = element.closest('section')!;
      const top = chapter.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: top + chapter.offsetHeight / 4, behavior: 'instant' });
    });
    const header = (await page.getByRole('banner').boundingBox())!;
    await expect.poll(async () => (await heading.boundingBox())!.y).toBeGreaterThanOrEqual(header.y + header.height);
  });
});

const STEPS = ['Zbytek doplní Invoo', 'Pošleš ji', 'Invoo hlídá termín', 'Zaplaceno'];

/** The dark modules of a QR code as QrCode draws them, inside its 4 modules of quiet zone. */
const qrPath = (text: string) =>
  qrMatrix(text)
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x + 4} ${y + 4}h1v1h-1z` : '')))
    .join('');

for (const [width, height] of [
  [320, 640],
  [360, 740],
  [768, 1024],
  [1280, 800],
  [1920, 1000],
] as const) {
  test(`without the 3D sheet the story is four short steps at ${width} px`, async ({ page }) => {
    await withoutDrawing(page);
    await page.setViewportSize({ width, height });
    await page.goto('./');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('.story__sticky')).toHaveCount(0);
    const steps = page.locator('.story__chapter:not(.story__chapter--opening)');
    await expect(steps.getByRole('heading', { level: 2 })).toHaveText(STEPS);
    await expect(steps.nth(3)).toContainText(/Zaplaceno \d{2}\. \d{2}\./);
    await expect(hero.flat(page).locator('.qr path')).toHaveAttribute('d', qrPath(EXAMPLE_QR));

    const overlaps = await page.evaluate(() => {
      const blocks = [
        ...document.querySelectorAll(
          '.header__in, .hero h1, .hero__say, .hero__points, .story__flat, .step-pic, .story__text h2, .story__text p',
        ),
      ].map((element) => ({ name: element.className || element.textContent, box: element.getBoundingClientRect() }));
      return blocks.flatMap((a, i) =>
        blocks
          .slice(i + 1)
          .filter(
            (b) =>
              a.box.left < b.box.right - 1 &&
              b.box.left < a.box.right - 1 &&
              a.box.top < b.box.bottom - 1 &&
              b.box.top < a.box.bottom - 1,
          )
          .map((b) => `${a.name} / ${b.name}`),
      );
    });
    expect(overlaps).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    // The staged story was five screens and more; one column of steps with the invoice stays under this.
    expect((await page.locator('.story').boundingBox())!.height).toBeLessThan(width < 560 ? 2600 : 1900);
  });
}

test.describe('the drawing lost in the middle of the story', () => {
  test.use({ sheet3d: true });

  test('a reader deep in the story stays at their chapter when the drawing is taken away', async ({ page }) => {
    await page.goto('./');
    await expect(hero.canvas(page)).toHaveCount(1);
    const heading = page.getByRole('heading', { name: 'Invoo hlídá termín' });
    // At once, so that the page hears of the loss before it hears of the scroll.
    await heading.evaluate((element) => {
      element.closest('section')!.scrollIntoView({ block: 'center' });
      const canvas = document.querySelector<HTMLCanvasElement>('.story__scene canvas')!;
      canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext();
    });
    await expect(hero.flat(page)).toHaveCount(1);
    await expect(heading).toBeInViewport();
  });
});

test('one wheel notch moves the plane of the call to action over several frames, never past its place', async ({
  page,
}) => {
  await page.goto('./');
  const plane = page.locator('.cta__plane');
  const left = () => plane.evaluate((element) => element.getBoundingClientRect().left);
  await plane.evaluate((element) => element.scrollIntoView({ block: 'end', behavior: 'instant' }));
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await expect.poll(() => plane.evaluate((element) => getComputedStyle(element).transform)).toMatch(/, 0, 0\)$/);
  const rest = await left();
  // Most of the section in: the plane has set off and is well short of its place.
  await page.locator('.cta').evaluate((section: HTMLElement) => {
    const top = section.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top - window.innerHeight + section.offsetHeight * 0.65, behavior: 'instant' });
  });
  await expect.poll(left).toBeLessThan(rest - 100);
  // Scroll-driven animations never finish; the transition does.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation instanceof CSSTransition)
        .map((animation) => animation.finished),
    ),
  );

  // One notch of a mouse wheel, and where the plane is in each of the frames after it.
  const way = await plane.evaluate(async (element) => {
    const seen = [element.getBoundingClientRect().left];
    window.scrollBy({ top: 100, behavior: 'instant' });
    for (let frame = 0; frame < 45; frame += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      seen.push(element.getBoundingClientRect().left);
    }
    return seen;
  });
  expect(new Set(way.map(Math.round)).size).toBeGreaterThan(5);
  expect(way).toEqual([...way].sort((a, b) => a - b));
  expect(way.at(-1)).toBeLessThanOrEqual(rest + 0.5);
});

test('at the end of a phone page the plane rests clear of the button of the call to action', async ({ page }) => {
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('./');
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
    const button = page.getByRole('link', { name: 'Vystavit fakturu' });
    const plane = page.locator('.cta__plane');
    await expect
      .poll(async () => {
        const [a, b] = [(await button.boundingBox())!, (await plane.boundingBox())!];
        return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      })
      .toBe(false);
  }
});

test('somebody new finds the way to the invoices of the old address, and back leads home again', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('link', { name: 'Přenes si faktury sem.' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Přenos faktur na invoo.cz' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Přenést ze staré adresy' })).toBeVisible();

  await page.goBack();
  await expect(hero.customer(page)).toBeVisible();
});
