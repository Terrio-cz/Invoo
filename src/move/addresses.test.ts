import { describe, expect, it } from 'vitest';
import { appLink, newAddress, oldAddress } from './addresses';

describe('newAddress', () => {
  it.each([
    ['an invoice with a query', '?x=1', '#faktura-2026-09-001', 'https://invoo.cz/?x=1#faktura-2026-09-001'],
    ['a page', '', '#nastaveni', 'https://invoo.cz/#nastaveni'],
    ['nothing', '', '', 'https://invoo.cz/'],
    ['its own parameter', '?prenos', '#faktury', 'https://invoo.cz/#faktury'],
    ['its own parameter with a value', '?prenos=1700', '#faktury', 'https://invoo.cz/#faktury'],
    ['its own parameter next to another', '?prenos&x=1', '', 'https://invoo.cz/?x=1'],
    ['a hash of 99 characters', '', `#${'a'.repeat(99)}`, `https://invoo.cz/#${'a'.repeat(99)}`],
    ['a query of 201 characters', `?${'a'.repeat(200)}`, '#faktury', 'https://invoo.cz/#faktury'],
  ])('keeps the place of a link with %s', (_, search, hash, expected) => {
    expect(newAddress('', search, hash)).toBe(expected);
  });

  it.each([
    ['a return from Google', '#access_token=a&state=b'],
    ['a hash over 99 characters', `#${'a'.repeat(100)}`],
  ])('takes nothing along from %s', (_, hash) => {
    expect(newAddress('prenos.html', '?x=1', hash)).toBe('https://invoo.cz/prenos.html');
  });
});

describe('oldAddress', () => {
  it('is another address at every click, so no redirect the browser remembers applies', () => {
    expect(oldAddress('#faktura-1', 1_700)).toBe('https://terrio-cz.github.io/Invoo/?prenos=1700#faktura-1');
    expect(oldAddress('#faktura-1', 1_701)).toBe('https://terrio-cz.github.io/Invoo/?prenos=1701#faktura-1');
  });

  it('takes no token from the hash along', () => {
    expect(oldAddress('#access_token=a', 1)).toBe('https://terrio-cz.github.io/Invoo/?prenos=1');
  });
});

describe('appLink', () => {
  const moved = new Map([['2026-09-001', '2026-09-001-2']]);

  it.each([
    ['the list without a place', '', '', './#faktury'],
    ['an invoice under its new id', '', '#faktura-2026-09-001', './#faktura-2026-09-001-2'],
    ['the edit of an invoice under its new id', '', '#upravit-2026-09-001', './#upravit-2026-09-001-2'],
    ['an invoice that kept its id', '?x=1', '#faktura-2026-09-002', './?x=1#faktura-2026-09-002'],
    ['the list for a hash that is no page', '', '#access_token=a', './#faktury'],
  ])('opens %s', (_, search, hash, expected) => {
    expect(appLink(search, hash, moved)).toBe(expected);
  });
});
