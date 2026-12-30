import { describe, expect, it } from 'vitest';
import { mailtoLink } from './mailtoLink';

describe('mailtoLink', () => {
  it('encodes special characters, diacritics and line ends of both fields', () => {
    expect(mailtoLink({ subject: 'a&b=c?d#e%f+g ř', body: 'první\ndruhý' })).toBe(
      'mailto:?subject=a%26b%3Dc%3Fd%23e%25f%2Bg%20%C5%99&body=prvn%C3%AD%0D%0Adruh%C3%BD',
    );
  });

  it('lets no text add a mail header', () => {
    const link = mailtoLink({ subject: 'x\r\nBcc: a@b.cz&cc=c@d.cz', body: 'y&bcc=e@f.cz' });
    const url = new URL(link ?? '');
    expect([...url.searchParams]).toEqual([
      ['subject', 'x\r\nBcc: a@b.cz&cc=c@d.cz'],
      ['body', 'y&bcc=e@f.cz'],
    ]);
    expect(url.pathname).toBe('');
  });

  it('replaces half of a surrogate pair and keeps a whole one', () => {
    expect(mailtoLink({ subject: 'a\uD83D', body: '😀' })).toBe('mailto:?subject=a%EF%BF%BD&body=%F0%9F%98%80');
  });

  it('gives no link over 2,000 characters', () => {
    // "mailto:?subject=" and "&body=" are 22 characters.
    expect(mailtoLink({ subject: '', body: 'x'.repeat(1_978) })).toHaveLength(2_000);
    expect(mailtoLink({ subject: '', body: 'x'.repeat(1_979) })).toBeNull();
  });
});
