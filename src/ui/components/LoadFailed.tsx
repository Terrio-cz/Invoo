import { useRef } from 'react';
import type { LazyModule } from '../useLazyModule';
import { useLoadAdvice } from '../useLoadAdvice';
import './loadFailed.css';

interface LoadFailedProps {
  /** The sentence naming what did not load. */
  what: string;
  part: LazyModule<unknown>;
}

/** A part of a page that did not load, with a retry in place. */
export function LoadFailed({ what, part }: LoadFailedProps) {
  const advice = useLoadAdvice();
  const shown = useRef<HTMLDivElement | null>(null);
  // The button leaves at the press, so the focus goes to what stays; a second failure is rendered and said anew.
  const again = () => {
    (shown.current?.closest('details')?.querySelector('summary') ?? shown.current)?.focus();
    part.retry();
  };

  return (
    <div className="load-failed container" ref={shown} tabIndex={-1}>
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
