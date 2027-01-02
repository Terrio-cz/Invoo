import { centsToInput, formatCzk, parseCents } from '../../domain/money';
import type { VatTreatment } from '../../domain/invoice';
import type { RemainingGroup } from '../../domain/creditNote';
import { vatLabel } from '../../domain/vatTreatment';
import { DecimalInput } from '../components/DecimalInput';
import { Field } from '../components/Field';
import { vatNote } from '../vatNote';

export const amountId = (treatment: VatTreatment) => `credit-amount-${treatment}`;

/** An empty field takes nothing back from its group. */
function parseAmount(text: string): number | null {
  if (text.trim() === '') return 0;
  const cents = parseCents(text);
  return cents !== null && cents >= 0 ? cents : null;
}

interface Wording {
  vatPayer: boolean;
  /** The invoice states its prices with VAT, so they go back with it too. */
  withVat: boolean;
  /** The invoice is paid, so the money goes back. */
  refund: boolean;
}

/** Until the invoice is paid nothing goes back: the price gets lower. The rate is named only to tell fields apart. */
function label(treatment: VatTreatment, { vatPayer, withVat, refund }: Wording, several: boolean): string {
  const ask = refund ? 'Kolik vrátit' : 'O kolik fakturu snížit';
  if (!vatPayer) return ask;
  if (treatment === 'reverseCharge') return `${ask} u položek, kde daň odvádí zákazník`;
  const note = vatNote(withVat, treatment);
  return several ? `${ask} v sazbě ${vatLabel(treatment)}, ${note}` : `${ask}, ${note}`;
}

interface CreditAmountsProps extends Wording {
  /** What is left of the invoice by VAT rate; only groups with something to give back get a field. */
  groups: readonly RemainingGroup[];
  entered: Partial<Record<VatTreatment, number>>;
  /** The field the last refusal points at. */
  invalid: VatTreatment | null;
  /** What that refusal says, under the field it points at. */
  error: string | null;
  onAmount: (treatment: VatTreatment, cents: number) => void;
  /** Told with every keystroke whether the typed text is a number at all. */
  onReadable: (treatment: VatTreatment, readable: boolean) => void;
}

/** How much of each part of the price goes back. */
export function CreditAmounts({
  groups,
  entered,
  vatPayer,
  withVat,
  refund,
  invalid,
  error,
  onAmount,
  onReadable,
}: CreditAmountsProps) {
  return groups.map(({ treatment, enteredCents }) => (
    <div
      key={treatment}
      onInput={(event) => onReadable(treatment, parseAmount((event.target as HTMLInputElement).value) !== null)}
    >
      <Field
        label={label(treatment, { vatPayer, withVat, refund }, groups.length > 1)}
        htmlFor={amountId(treatment)}
        hint={`Nejvýš ${formatCzk(enteredCents)}`}
        error={invalid === treatment ? error : null}
      >
        <DecimalInput
          id={amountId(treatment)}
          value={entered[treatment] ?? 0}
          format={(cents) => (cents === 0 ? '' : centsToInput(cents))}
          parse={parseAmount}
          onCommit={(cents) => onAmount(treatment, cents)}
          invalidHint="Zadej částku jako kladné číslo, třeba 500."
        />
      </Field>
    </div>
  ));
}
