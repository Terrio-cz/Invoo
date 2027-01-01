import { describe, expect, it } from 'vitest';
import { mayLeavePage, pageAfterSignIn, type PageNow } from './driveLeave';

const idle: PageNow = {
  hash: '#faktury',
  visible: true,
  printing: false,
  held: false,
  typing: false,
  link: 'permission',
  stored: true,
};

describe('mayLeavePage', () => {
  it.each<[string, Partial<PageNow>, boolean]>([
    ['the list of invoices', {}, true],
    ['an invoice', { hash: '#faktura-2026-09-001' }, true],
    ['the settings', { hash: '#nastaveni' }, true],
    ['the start', { hash: '' }, true],
    ['a new invoice', { hash: '#nova-faktura' }, false],
    ['an invoice being edited', { hash: '#upravit-2026-09-001' }, false],
    ['a form with changes', { held: true }, false],
    ['a field the user is in', { typing: true }, false],
    ['a page being printed', { printing: true }, false],
    ['a page nobody sees', { visible: false }, false],
    ['a question about the invoices', { link: 'conflict' }, false],
    ['a save under way', { link: 'saving' }, false],
    ['data the browser does not hold', { stored: false }, false],
  ])('for %s', (_case, change, expected) => {
    expect(mayLeavePage({ ...idle, ...change })).toBe(expected);
  });
});

describe('pageAfterSignIn', () => {
  it.each([
    ['', '#faktury'],
    ['#uvod', '#faktury'],
    ['#nastaveni', '#nastaveni'],
    ['#faktura-2026-09-001', '#faktura-2026-09-001'],
  ])('from %j leads to %s', (hash, expected) => {
    expect(pageAfterSignIn(hash)).toBe(expected);
  });
});
