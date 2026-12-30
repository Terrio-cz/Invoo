import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AresLookupState } from '../aresLookup';
import { AresLookup } from './AresLookup';

const render = (state: AresLookupState) =>
  renderToStaticMarkup(<AresLookup id="ares" state={state} onStart={() => undefined} />);

describe('AresLookup', () => {
  it('says what is sent before the first click', () => {
    const html = render({ status: 'idle', message: '' });
    expect(html).toContain('aria-describedby="ares-note"');
    expect(html).toContain('id="ares-note">IČO se odešle do registru ARES (ares.gov.cz). Nic jiného se neposílá.<');
  });

  it('has an empty status region before the first message', () => {
    expect(render({ status: 'idle', message: '' })).toMatch(/<p [^>]*role="status"><\/p>/);
  });

  it('keeps the button focusable while loading', () => {
    const html = render({ status: 'loading', message: 'Hledám v ARES…' });
    expect(html).toContain('aria-disabled="true"');
    expect(html).not.toMatch(/\sdisabled/);
  });

  it('escapes HTML in a message', () => {
    const html = render({ status: 'failed', message: '<b>chyba</b>' });
    expect(html).toContain('&lt;b&gt;chyba&lt;/b&gt;');
    expect(html).not.toContain('<b>');
  });
});
