import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { markDateProblem, type InvoiceMark } from '../../domain/invoiceMark';
import { todayIso } from '../clock';
import { Field } from './Field';

interface MarkTexts {
  label: string;
  change: string;
  /** Offered instead of `change` while the mark has no day. */
  add?: string;
}

const TEXTS: Record<InvoiceMark, MarkTexts> = {
  sent: { label: 'Datum odeslání', change: 'Změnit datum odeslání' },
  reminded: { label: 'Datum připomenutí', change: 'Změnit datum připomenutí' },
  paid: { label: 'Datum úhrady', change: 'Změnit datum úhrady', add: 'Doplnit datum úhrady' },
};

interface MarkDateProps {
  mark: InvoiceMark;
  /** The stored day; null or '' when the data has none. */
  date: string | null;
  /** The form is shown; the page keeps it, so it knows when another tab takes the mark away under it. */
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** Called only with a valid day the user changed. */
  onSave: (date: string) => void;
  /** Says what the day is where the mark means something else, like money going back. */
  texts?: MarkTexts;
}

/** Corrects the day of a mark. */
export function MarkDate({ mark, date, open, onOpen, onClose, onSave, texts = TEXTS[mark] }: MarkDateProps) {
  // The draft is stored only on submit: while a year is typed the input holds complete but wrong dates (0002, 0020).
  const [draft, setDraft] = useState('');
  // Compared with the draft instead of `date`: an untouched form must not undo a correction made in another tab.
  const [openedWith, setOpenedWith] = useState('');
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const id = `mark-date-${mark}`;

  useEffect(() => {
    if (open) input.current?.focus();
    // Only when the focus fell with the form: opening another mark's form closes this one and keeps the focus there.
    else if (wasOpen.current && document.activeElement === document.body) opener.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const start = () => {
    setDraft(date ?? '');
    setOpenedWith(date ?? '');
    setError(null);
    onOpen();
  };

  if (!open) {
    return (
      <button ref={opener} type="button" className="btn btn--ghost btn--sm" onClick={start}>
        {!date && texts.add ? texts.add : texts.change}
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
    if (draft !== openedWith) onSave(draft);
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    onClose();
  };

  return (
    <form className="mark-date" noValidate onSubmit={submit} onKeyDown={onKeyDown}>
      <Field label={texts.label} htmlFor={id} error={error}>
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
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
          Zrušit
        </button>
      </div>
    </form>
  );
}
