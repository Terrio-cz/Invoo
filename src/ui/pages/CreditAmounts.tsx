import { centsToInput, formatCzk, parseCents } from '../../domain/money';
import type { VatTreatment } from '../../domain/invoice';
import type { TaxGroup } from '../../domain/taxGroups';
import { vatLabel } from '../../domain/vatTreatment';
import { DecimalInput } from '../components/DecimalInput';
import { Field } from '../components/Field';

export const amountId = (treatment: VatTreatment) => `credit-amount-${treatment}`;

/** An empty field takes nothing back from its group. */
function parseAmount(text: string): number | null {
  if (text.trim() === '') return 0;
  const cents = parseCents(text);
  return cents !== null && cents >= 0 ? cents : null;
}

function label(treatment: VatTreatment, vatPayer: boolean): string {
  if (!vatPayer) return 'Kolik vrátit';
  if (treatment === 'reverseCharge') return 'Kolik vrátit u položek, kde daň odvádí zákazník';
  return `Kolik vrátit v sazbě ${vatLabel(treatment)}, bez DPH`;
}

interface CreditAmountsProps {
  /** What is left of the invoice by VAT rate; only groups with something to give back get a field. */
  groups: readonly TaxGroup[];
  entered: Partial<Record<VatTreatment, number>>;
  vatPayer: boolean;
  /** The field the last refusal points at. */
  invalid: VatTreatment | null;
  onAmount: (treatment: VatTreatment, cents: number) => void;
  /** Told with every keystroke whether the typed text is a number at all. */
  onReadable: (treatment: VatTreatment, readable: boolean) => void;
}

/** How much of each part of the price goes back. */
export function CreditAmounts({ groups, entered, vatPayer, invalid, onAmount, onReadable }: CreditAmountsProps) {
  return groups.map(({ treatment, baseCents }) => (
    <div
      key={treatment}
      onInput={(event) => onReadable(treatment, parseAmount((event.target as HTMLInputElement).value) !== null)}
    >
      <Field label={label(treatment, vatPayer)} htmlFor={amountId(treatment)} hint={`Nejvýš ${formatCzk(baseCents)}`}>
        <DecimalInput
          id={amountId(treatment)}
          value={entered[treatment] ?? 0}
          format={(cents) => (cents === 0 ? '' : centsToInput(cents))}
          parse={parseAmount}
          onCommit={(cents) => onAmount(treatment, cents)}
          invalidHint="Zadej částku jako kladné číslo, třeba 500."
          aria-invalid={invalid === treatment}
        />
      </Field>
    </div>
  ));
}
