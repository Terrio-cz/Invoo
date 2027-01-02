import { useCallback, useRef } from 'react';
import type { LazyModule } from '../useLazyModule';
import { useLoadAdvice } from '../useLoadAdvice';
import './loadFailed.css';

interface LoadFailedProps {
  /** The sentence naming what did not load. */
  what: string;
  part: LazyModule<unknown>;
  /** Where the focus goes once the part is there; not needed inside a <details>, whose summary keeps it. */
  then?: string;
}

/** A part of a page that did not load, with a retry in place. */
export function LoadFailed({ what, part, then }: LoadFailedProps) {
  const advice = useLoadAdvice();
  const shown = useRef<HTMLDivElement | null>(null);
  const box = useCallback(
    (element: HTMLDivElement) => {
      shown.current = element;
      return () => {
        if (then && document.activeElement === element) {
          queueMicrotask(() => document.querySelector<HTMLElement>(then)?.focus());
        }
      };
    },
    [then],
  );
  // The button leaves at the press, so the focus goes to what stays; a second failure is rendered and said anew.
  const again = () => {
    (shown.current?.closest('details')?.querySelector('summary') ?? shown.current)?.focus();
    part.retry();
  };

  return (
    <div className="load-failed container" ref={box} tabIndex={-1}>
      {part.retrying ? (
        <p role="status">Otevírám…</p>
      ) : (
        <>
          <p className="field__hint field__hint--error" role="alert">
            {what} {advice}
          </p>
          <button type="button" className="btn btn--light btn--sm" onClick={again}>
            Zkusit znovu
          </button>
        </>
      )}
    </div>
  );
}
