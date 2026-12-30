import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DiscountInput } from './DiscountInput';

const htmlOf = (cents: number) =>
  renderToStaticMarkup(
    <DiscountInput id="d" value={{ kind: 'amount', cents }} onChange={() => undefined} kindLabel="Typ slevy" />,
  );

describe('DiscountInput', () => {
  it('names the maximum for an amount one haléř above it', () => {
    const html = htmlOf(1_000_000_000_001);
    expect(html).toContain('value="10000000000,01"');
    expect(html).toContain('Zadej slevu od 0 do 10 000 000 000 Kč, nejvýš 2 desetinná místa.');
  });

  it('takes the maximum itself without a hint', () => {
    const html = htmlOf(1_000_000_000_000);
    expect(html).toContain('value="10000000000"');
    expect(html).not.toContain('Zadej slevu');
  });
});
