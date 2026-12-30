import { useRef, useState } from 'react';
import type { Discount } from '../../domain/discount';
import { parseDiscountAmount, parseDiscountPercent, percentToInput } from '../../domain/discountInput';
import { centsToInput } from '../../domain/money';
import { DecimalInput } from './DecimalInput';
import './discount.css';

type Kind = Discount['kind'];

interface DiscountInputProps {
  id: string;
  value: Discount | undefined;
  /** Gets undefined for an empty or zero discount. */
  onChange: (discount: Discount | undefined) => void;
  /** The accessible name of the % / Kč select, which has no visible label. */
  kindLabel: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

const KINDS = {
  percent: {
    parse: parseDiscountPercent,
    format: percentToInput,
    invalidHint: 'Zadej slevu od 0 do 100 %, nejvýš 2 desetinná místa.',
  },
  amount: {
    parse: parseDiscountAmount,
    format: centsToInput,
    invalidHint: 'Zadej slevu od 0 do 10 000 000 000 Kč, nejvýš 2 desetinná místa.',
  },
} as const;

// Both kinds count in hundredths: of a percent, or of a crown.
function hundredths(discount: Discount | undefined): number {
  if (!discount) return 0;
  return discount.kind === 'percent' ? discount.basisPoints : discount.cents;
}

function toDiscount(kind: Kind, value: number): Discount | undefined {
  if (value === 0) return undefined;
  return kind === 'percent' ? { kind, basisPoints: value } : { kind, cents: value };
}

/** A discount in % or Kč. Switching the kind keeps the number as typed when it is valid there, else clears it. */
export function DiscountInput(props: DiscountInputProps) {
  const { id, value, onChange, kindLabel } = props;
  // The kind chosen while there is no discount to carry it.
  const [emptyKind, setEmptyKind] = useState<Kind>(value?.kind ?? 'percent');
  const boxRef = useRef<HTMLDivElement>(null);
  const kind = value?.kind ?? emptyKind;
  const { parse, format, invalidHint } = KINDS[kind];

  const commit = (nextKind: Kind, number: number) => {
    setEmptyKind(nextKind);
    onChange(toDiscount(nextKind, number));
  };

  const switchKind = (nextKind: Kind) => {
    // The text on screen, not the committed value: "150" is no percentage, so only its valid start "15" was committed.
    const typed = boxRef.current?.querySelector('input')?.value ?? '';
    commit(nextKind, KINDS[nextKind].parse(typed) ?? 0);
  };

  return (
    <div className="discount" ref={boxRef}>
      {/* A new kind starts the input again from the committed number, so it never shows one that does not count. */}
      <DecimalInput
        key={kind}
        id={id}
        value={hundredths(value)}
        format={(number) => (number === 0 ? '' : format(number))}
        parse={parse}
        onCommit={(number) => commit(kind, number)}
        invalidHint={invalidHint}
        aria-describedby={props['aria-describedby']}
        aria-invalid={props['aria-invalid']}
      />
      <select
        className="input discount__kind"
        aria-label={kindLabel}
        value={kind}
        onChange={(event) => switchKind(event.target.value === 'amount' ? 'amount' : 'percent')}
      >
        <option value="percent">%</option>
        <option value="amount">Kč</option>
      </select>
    </div>
  );
}
