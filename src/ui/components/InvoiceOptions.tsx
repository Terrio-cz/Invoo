import { addDays, diffDays, formatCzechDate } from '../../domain/dates';
import type { Discount } from '../../domain/discount';
import type { Invoice } from '../../domain/invoice';
import { variableSymbolFor } from '../../domain/invoiceNumber';
import { invoiceDiscountProblem } from '../../domain/invoiceValidation';
import { LIMITS } from '../../domain/limits';
import { discountHint, sumsWithVat, vatNote } from '../vatNote';
import { DiscountInput } from './DiscountInput';
import { Field } from './Field';
import { More } from './More';
import { TemplatePicker } from './TemplatePicker';
import { Toggle } from './Toggle';

/** The fields inside "Číslo, datum, poznámka a další". */
const MORE_FIELDS = new Set(['f-number', 'f-vs', 'f-issue', 'f-duzp', 'f-note', 'f-discount']);

/** What the closed options are set to. */
function moreNote(invoice: Invoice): string {
  const parts = [`Číslo ${invoice.number || 'chybí'}`, `vystaveno ${formatCzechDate(invoice.issueDate)}`];
  if (invoice.discount) parts.push('se slevou');
  if (invoice.note.trim()) parts.push('s poznámkou');
  if (invoice.showQr && invoice.supplier.bankAccount.trim()) parts.push('s QR platbou');
  return parts.join(', ');
}

interface InvoiceOptionsProps {
  /** The invoice as shown and saved. */
  invoice: Invoice;
  /** What the form holds. */
  draft: Invoice;
  isNew: boolean;
  problem: { message: string; targetId: string } | null;
  /** A field among these options that was clicked on the paper. */
  pointed: { id: string } | null;
  onChange: (change: (current: Invoice) => Invoice) => void;
  onDiscount: (discount: Discount | undefined) => void;
}

/** Everything about an invoice that its sentence does not say. */
export function InvoiceOptions(props: InvoiceOptionsProps) {
  const { invoice, draft, isNew, problem, pointed, onChange, onDiscount } = props;
  const vatPayer = invoice.supplier.vatPayer;
  const account = invoice.supplier.bankAccount.trim();
  const errorFor = (targetId: string) => (problem?.targetId === targetId ? problem.message : null);
  const patch = (changes: Partial<Invoice>) => onChange((current) => ({ ...current, ...changes }));

  const changeNumber = (number: string) => {
    // The variable symbol follows the number until the user types their own.
    const vsIsAuto = draft.variableSymbol === variableSymbolFor(draft.number);
    patch({ number, ...(vsIsAuto ? { variableSymbol: variableSymbolFor(number) } : {}) });
  };

  const changeIssueDate = (issueDate: string) => {
    if (!issueDate) return;
    const supplyFollows = draft.taxableSupplyDate === draft.issueDate;
    const term = diffDays(invoice.issueDate, invoice.dueDate);
    patch({
      issueDate,
      dueDate: addDays(issueDate, Math.max(0, term || 0)),
      ...(supplyFollows ? { taxableSupplyDate: issueDate } : {}),
    });
  };

  return (
    <More
      title="Číslo, datum, poznámka a další"
      note={moreNote(invoice)}
      openFor={problem && MORE_FIELDS.has(problem.targetId) ? problem : pointed}
    >
      <Field label="Poznámka na faktuře (nepovinné)" htmlFor="f-note" error={errorFor('f-note')}>
        <textarea
          id="f-note"
          className="input textarea"
          rows={3}
          maxLength={LIMITS.note}
          value={draft.note}
          onChange={(event) => patch({ note: event.target.value })}
        />
      </Field>
      <Field
        label="Sleva z celé faktury (nepovinné)"
        htmlFor="f-discount"
        className="items__discount"
        hint={vatPayer ? discountHint(vatNote(sumsWithVat(invoice))) : undefined}
        error={invoiceDiscountProblem(invoice)}
      >
        <DiscountInput
          id="f-discount"
          value={draft.discount}
          kindLabel="Typ slevy z celé faktury"
          onChange={onDiscount}
        />
      </Field>
      <div className="grid-2">
        <Field label="Číslo faktury" htmlFor="f-number" error={errorFor('f-number')}>
          <input
            id="f-number"
            className="input"
            maxLength={LIMITS.text}
            value={draft.number}
            onChange={(event) => changeNumber(event.target.value)}
          />
        </Field>
        <Field
          label="Variabilní symbol"
          htmlFor="f-vs"
          hint="Podle něj spáruješ platbu. Nejvýš 10 číslic."
          error={errorFor('f-vs')}
        >
          <input
            id="f-vs"
            className="input"
            inputMode="numeric"
            maxLength={10}
            value={draft.variableSymbol}
            onChange={(event) => patch({ variableSymbol: event.target.value.replace(/\D/g, '').slice(0, 10) })}
          />
        </Field>
        <Field label="Datum vystavení" htmlFor="f-issue" error={errorFor('f-issue')}>
          <input
            id="f-issue"
            className="input"
            type="date"
            value={draft.issueDate}
            onChange={(event) => changeIssueDate(event.target.value)}
          />
        </Field>
        {vatPayer ? (
          <Field
            label="Datum zdanitelného plnění (DUZP)"
            htmlFor="f-duzp"
            error={errorFor('f-duzp')}
            className="span-2"
            hint="Na daňovém dokladu je povinné. Obvykle je stejné jako datum vystavení."
          >
            <input
              id="f-duzp"
              className="input"
              type="date"
              value={draft.taxableSupplyDate}
              onChange={(event) => event.target.value && patch({ taxableSupplyDate: event.target.value })}
            />
          </Field>
        ) : null}
      </div>
      <Toggle
        checked={draft.showQr}
        onChange={(showQr) => patch({ showQr })}
        label="QR platba na faktuře"
        hint={
          account
            ? `Z účtu ${account}, částky a variabilního symbolu.`
            : isNew
              ? 'Nejdřív doplň číslo účtu v nastavení.'
              : // An issued invoice keeps its own account, so the settings cannot help it.
                'Faktura vznikla bez čísla účtu, QR platba na ní proto nebude.'
        }
      />
      <TemplatePicker
        name="f-template"
        legend="Vzhled"
        value={invoice.appearance.template}
        onChange={(template) =>
          onChange((current) => ({ ...current, appearance: { ...current.appearance, template } }))
        }
        hint={
          isNew
            ? 'Barvu, logo a patičku vezme faktura z nastavení. Uložená faktura si vzhled pamatuje.'
            : 'Barvu, logo a patičku si faktura pamatuje z doby uložení.'
        }
      />
    </More>
  );
}
