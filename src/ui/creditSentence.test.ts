import { describe, expect, it } from 'vitest';
import { creditSentence } from './creditSentence';

const text = (part: boolean, refund: boolean) =>
  creditSentence({ part, refund, invoiceCents: 1_210_000, restCents: null }).replace(/\u00a0/g, ' ');

describe('creditSentence', () => {
  it('speaks of lowering the price while the invoice is unpaid', () => {
    expect(text(true, false)).toBe(
      'Fakturu na 12 100 Kč snížíš jen o část. Zákazník ještě neplatil, takže nic nevracíš.',
    );
  });

  it('speaks of money going back once it is paid', () => {
    expect(text(true, true)).toBe('Z faktury na 12 100 Kč vrátíš jen část a zákazníkovi ty peníze pošleš.');
  });
});
