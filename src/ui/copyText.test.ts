import { describe, expect, it } from 'vitest';
import { copyText } from './copyText';

describe('copyText', () => {
  it('puts the text in the clipboard', async () => {
    let held = '';
    const clipboard = {
      writeText: (text: string) => {
        held = text;
        return Promise.resolve();
      },
    };
    await expect(copyText('Dobrý den', clipboard)).resolves.toBe(true);
    expect(held).toBe('Dobrý den');
  });

  it('reports a refused write', async () => {
    const refusing = { writeText: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')) };
    await expect(copyText('Dobrý den', refusing)).resolves.toBe(false);
  });

  it('reports a browser without a clipboard', async () => {
    // Node has a navigator without a clipboard, like a page on an insecure origin.
    await expect(copyText('Dobrý den')).resolves.toBe(false);
  });
});
