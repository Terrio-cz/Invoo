import type { BrowserContext, Page } from '@playwright/test';
import { editor } from './forms';
import { expect, test } from './test';

// An invented company under an IČO that ARES does not know. The real server is never asked: every test stubs it.
const ICO = '90000005';
const ARES_URL = `https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/${ICO}`;
const COMPANY = {
  ico: ICO,
  obchodniJmeno: 'Smyšlená pekárna s.r.o.',
  dic: 'CZ90000005',
  sidlo: { kodStatu: 'CZ', nazevUlice: 'Mlýnská', cisloDomovni: 12, nazevObce: 'Vymyšlenov', psc: 76332 },
};

interface AresStub {
  /** The URL of every request that reached the stub, in order. */
  requests: string[];
  /** Resolves when the first answer was handed to the browser. */
  answered: Promise<void>;
}

/** Answers ARES with the invented company once `release` resolves. */
async function stubAres(context: BrowserContext, release: Promise<void> = Promise.resolve()): Promise<AresStub> {
  const requests: string[] = [];
  let done = () => {};
  const answered = new Promise<void>((resolve) => (done = resolve));
  await context.route('https://ares.gov.cz/**', async (route) => {
    requests.push(route.request().url());
    await release;
    await route.fulfill({ json: COMPANY, headers: { 'access-control-allow-origin': '*' } });
    done();
  });
  return { requests, answered };
}

/** The lookup's status line while it says something; the toasts are a status region too. */
function lookupStatus(page: Page) {
  return page.getByRole('status').filter({ hasText: /ARES|údaje jsou vyplněné/ });
}

test('a company is looked up in ARES only after the click and fills in the customer', async ({ page, context }) => {
  const ares = await stubAres(context);
  await page.goto('./');
  await editor.open(page);

  const ico = editor.ico(page);
  await ico.fill(ICO);
  await ico.press('Tab');
  await expect(ico).not.toBeFocused();
  // A lookup that typing or leaving the field started would say so here at once, before any request is seen.
  await expect(lookupStatus(page)).toHaveCount(0);
  expect(ares.requests).toEqual([]);

  await editor.lookUpInAres(page).click();
  await expect(lookupStatus(page)).toHaveText('Hotovo, údaje jsou vyplněné. Zkontroluj je.');
  await expect(editor.customerName(page)).toHaveValue('Smyšlená pekárna s.r.o.');
  await expect(editor.street(page)).toHaveValue('Mlýnská 12');
  await expect(editor.zip(page)).toHaveValue('763 32');
  await expect(editor.city(page)).toHaveValue('Vymyšlenov');
  await expect(editor.optionalDic(page)).toHaveValue('CZ90000005');
  expect(ares.requests).toEqual([ARES_URL]);
});

test('a customer edited while a lookup runs is not overwritten by the late answer', async ({ page, context }) => {
  let release = () => {};
  const ares = await stubAres(context, new Promise<void>((resolve) => (release = resolve)));
  await page.goto('./');
  await editor.open(page);
  await editor.ico(page).fill(ICO);
  await editor.lookUpInAres(page).click();
  await expect(lookupStatus(page)).toHaveText('Hledám v ARES…');

  const name = editor.customerName(page);
  await name.fill('Odběratel Test a.s.');
  // The edit drops the lookup at once. One still running here would put its company over the typed name.
  await expect(lookupStatus(page)).toHaveCount(0);
  release();
  await ares.answered;
  await expect(name).toHaveValue('Odběratel Test a.s.');
  await expect(editor.street(page)).toHaveValue('');
});
