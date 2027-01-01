import { useState, type ReactNode, type RefObject } from 'react';
import { useLazyModule } from '../useLazyModule';
import './yearlySummary.css';

interface YearlyPanelProps<T> {
  className: string;
  title: string;
  /** What the summary is for, in words of somebody who needs it once a year. */
  purpose: string;
  panel: RefObject<HTMLDetailsElement | null>;
  /** The code of `body`, fetched at the first opening; a function of a module. */
  load: () => Promise<T>;
  body: (module: T) => ReactNode;
  /** What stays in the panel whether it is open or not. */
  children?: ReactNode;
}

/**
 * A once-a-year summary, closed until asked for. A closed one renders no body: the list page re-renders on its view
 * changes. What the user chose in it is the caller's, so closing keeps it.
 */
export function YearlyPanel<T>({ className, title, purpose, panel, load, body, children }: YearlyPanelProps<T>) {
  const [open, setOpen] = useState(false);
  const { module, failed } = useLazyModule(open ? load : null);

  return (
    <details className={`card yearly ${className}`} ref={panel} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <span className="yearly__title">{title}</span>
        <span className="yearly__for">{purpose}</span>
      </summary>
      {children}
      {open && module ? body(module) : null}
      {open && failed ? (
        <p className="field__hint field__hint--error" role="alert">
          Přehled se nepodařilo načíst. Obnov stránku a zkus to znovu.
        </p>
      ) : null}
    </details>
  );
}
