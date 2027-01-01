import { describe, expect, it } from 'vitest';
import { driveConfig, driveSupported } from './driveConfig';

const REGISTERED = 'https://invoo.cz/';
const OWN_ID = '1-test.apps.googleusercontent.com';

describe('driveConfig', () => {
  it.each([
    ['the registered address', REGISTERED, true],
    ['the address without a certificate', 'http://invoo.cz/', false],
    ['the address with www', 'https://www.invoo.cz/', false],
    ['a page below the address', 'https://invoo.cz/jina/', false],
    ['the address Invoo moved from', 'https://terrio-cz.github.io/Invoo/', true],
    ['another project of the same site', 'https://terrio-cz.github.io/Other/', false],
    ['a preview on this computer', 'http://localhost:4173/', false],
  ])('on %s says whether Google would let the user in', (_case, appUrl, offered) => {
    expect(driveConfig(appUrl, undefined) !== null).toBe(offered);
  });

  it('takes the client id the build names on any address', () => {
    expect(driveConfig('http://localhost:4173/', OWN_ID)).toEqual({ clientId: OWN_ID });
  });

  it.each([[''], ['https://evil.example/'], [42]])('hides the offer for the broken client id %j', (clientId) => {
    expect(driveConfig(REGISTERED, clientId)).toBeNull();
  });
});

describe('driveSupported', () => {
  const page = { isSecureContext: true, self: 1, top: 1, indexedDB: {}, navigator: { locks: {} } };

  it('needs no file pickers, which Firefox and Safari do not have', () => {
    expect(driveSupported(page)).toBe(true);
  });

  it.each([
    ['embedded in another one', { top: 2 }],
    ['without a certificate', { isSecureContext: false }],
    ['without a database', { indexedDB: undefined }],
  ])('refuses a page %s', (_case, change) => {
    expect(driveSupported({ ...page, ...change })).toBe(false);
  });
});
