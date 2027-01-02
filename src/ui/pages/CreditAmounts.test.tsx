import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { RemainingGroup } from '../../domain/creditNote';
import { CreditAmounts } from './CreditAmounts';

const group = (treatment: RemainingGroup['treatment']): RemainingGroup => ({
  treatment,
  baseCents: 100_000,
  vatCents: 0,
  enteredCents: 100_000,
});

const labels = (groups: RemainingGroup[], refund: boolean, vatPayer = true, withVat = false) =>
  [
    ...renderToStaticMarkup(
      <CreditAmounts
        groups={groups}
        entered={{}}
        vatPayer={vatPayer}
        withVat={withVat}
        refund={refund}
        invalid={null}
        error={null}
        onAmount={() => {}}
        onReadable={() => {}}
      />,
    ).matchAll(/<label[^>]*>([^<]*)<\/label>/g),
  ].map((match) => match[1]!.replace(/\u00a0/g, ' '));

describe('CreditAmounts', () => {
  it.each([
    [false, 'O kolik fakturu snížit, bez DPH'],
    [true, 'Kolik vrátit, bez DPH'],
  ])('names no rate beside a single field (paid: %s)', (paid, label) => {
    expect(labels([group(21)], paid)).toEqual([label]);
  });

  it.each([
    [false, 'O kolik fakturu snížit'],
    [true, 'Kolik vrátit'],
  ])('names the rate when fields must be told apart (paid: %s)', (paid, ask) => {
    expect(labels([group(21), group(12), group('reverseCharge')], paid)).toEqual([
      `${ask} v sazbě 21 %, bez DPH`,
      `${ask} v sazbě 12 %, bez DPH`,
      `${ask} u položek, kde daň odvádí zákazník`,
    ]);
  });

  it('asks for amounts with VAT when the invoice has such prices, but not under the reverse charge', () => {
    expect(labels([group(21), group('reverseCharge')], false, true, true)).toEqual([
      'O kolik fakturu snížit v sazbě 21 %, včetně DPH',
      'O kolik fakturu snížit u položek, kde daň odvádí zákazník',
    ]);
  });

  it('asks a non-payer for the amount alone', () => {
    expect(labels([group(0)], false, false)).toEqual(['O kolik fakturu snížit']);
  });

  it('ties the refusal of an amount to its field', () => {
    const markup = renderToStaticMarkup(
      <CreditAmounts
        groups={[group(21), group(12)]}
        entered={{ 21: 200_000 }}
        vatPayer
        withVat={false}
        refund={false}
        invalid={21}
        error="Snížit jde nejvýš o 1 000,00 Kč."
        onAmount={() => {}}
        onReadable={() => {}}
      />,
    );
    expect(markup).toMatch(
      /<input id="credit-amount-21"[^>]*aria-invalid="true"[^>]*aria-describedby="credit-amount-21-hint"/,
    );
    expect(markup).toMatch(/id="credit-amount-21-hint"[^>]*>Snížit jde nejvýš o 1 000,00 Kč\.</);
  });
});
