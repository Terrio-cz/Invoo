import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { markDateProblem, type InvoiceMark } from '../../domain/invoiceMark';
import { todayIso } from '../clock';
import { Field } from './Field';

const TEXTS: Record<InvoiceMark, { label: string; change: string }> = {
  sent: { label: 'Datum odeslání', change: 'Změnit datum odeslání' },
  reminded: { label: 'Datum připomenutí', change: 'Změnit datum připomenutí' },
  paid: { label: 'Datum úhrady', change: 'Změnit datum úhrady' },
};

interface MarkDateProps {
  mark: InvoiceMark;
  /** The stored day; null or '' when the data has none. */
  date: string | null;
  /** Called only with a valid day that differs from the stored one. */
  onSave: (date: string) => void;
}

/** Corrects the day of a mark. */
export function MarkDate({ mark, date, onSave }: MarkDateProps) {
  // The draft is stored only on submit: while a year is typed the input holds complete but wrong dates (0002, 0020).
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const open = draft !== null;
  const id = `mark-date-${mark}`;

  useEffect(() => {
    if (open) input.current?.focus();
    else if (wasOpen.current) opener.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const close = () => {
    setDraft(null);
    setError(null);
  };

  if (draft === null) {
    return (
      <button ref={opener} type="button" className="btn btn--ghost btn--sm" onClick={() => setDraft(date ?? '')}>
        {mark === 'paid' && !date ? 'Doplnit datum úhrady' : TEXTS[mark].change}
      </button>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = markDateProblem(draft, todayIso());
    if (problem) {
      setError(problem);
      input.current?.focus();
      return;
    }
    if (draft !== date) onSave(draft);
    close();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    close();
  };

  return (
    <form className="mark-date" noValidate onSubmit={submit} onKeyDown={onKeyDown}>
      <Field label={TEXTS[mark].label} htmlFor={id} error={error}>
        <input
          ref={input}
          id={id}
          type="date"
          className="input"
          min="2000-01-01"
          max={todayIso()}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
        />
      </Field>
      <div className="mark-date__actions">
        <button type="submit" className="btn btn--dark btn--sm">
          Uložit datum
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={close}>
          Zrušit
        </button>
      </div>
    </form>
  );
}
