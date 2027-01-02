import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { TaxGroup } from '../../domain/taxGroups';
import { CreditAmounts } from './CreditAmounts';

const group = (treatment: TaxGroup['treatment']): TaxGroup => ({ treatment, baseCents: 100_000, vatCents: 0 });

const labels = (groups: TaxGroup[], refund: boolean, vatPayer = true) =>
  [
    ...renderToStaticMarkup(
      <CreditAmounts
        groups={groups}
        entered={{}}
        vatPayer={vatPayer}
        refund={refund}
        invalid={null}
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

  it('asks a non-payer for the amount alone', () => {
    expect(labels([group(0)], false, false)).toEqual(['O kolik fakturu snížit']);
  });
});
