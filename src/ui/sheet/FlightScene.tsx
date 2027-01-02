import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Invoice } from '../../domain/invoice';
import { flightPose, type FlightBox, type FlightKind } from './flightPose';
import { clamp } from './pose';
import { SheetScene, type SceneSize } from './SheetScene';

export interface Flight {
  kind: FlightKind;
  invoice: Invoice;
  /** The data URL of the invoice's logo, null for none. */
  logo: string | null;
  /** Where the invoice lies on the page. */
  from: FlightBox;
  stamp?: string;
}

const LENGTH: Record<FlightKind, number> = { send: 2.5, land: 2.1 };
/** A moment on the paper before it moves. */
const HOLD = 0.06;

/** The invoice in the air above the page: once, for a moment, with nothing to press. */
export function FlightScene({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  const [gone, setGone] = useState(false);
  const [started, setStarted] = useState(false);
  const overlay = useRef<HTMLDivElement>(null);
  const first = useRef<DOMRect | null>(null);
  const began = useRef<SceneSize | null>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  const over = useRef(false);
  const finish = useCallback(() => {
    // The last frames and the timer may both come here.
    if (over.current) return;
    over.current = true;
    setGone(true);
    done.current();
  }, []);
  useEffect(() => {
    // For a hidden tab or lost frames, when the flight's own end never comes.
    const timer = window.setTimeout(finish, (LENGTH[flight.kind] + 1) * 1000);
    return () => window.clearTimeout(timer);
  }, [finish, flight.kind]);

  /** Where the invoice lies now: the page may have been scrolled or turned since the click. */
  const paperNow = useCallback((): FlightBox => {
    const { from } = flight;
    // The same element detail.css hides while the overlay is there.
    const paper = overlay.current?.classList.contains('flight-overlay')
      ? document.querySelector('.case__paper .paper')
      : null;
    if (!paper) return from;
    const rect = paper.getBoundingClientRect();
    // Measured against the first look while it is hidden, which cancels the shift the style gives it then.
    first.current ??= rect;
    const grown = rect.width / first.current.width || 1;
    return {
      left: from.left + rect.left - first.current.left,
      top: from.top + rect.top - first.current.top,
      width: from.width * grown,
      height: from.height * grown,
    };
  }, [flight]);

  const frame = useCallback(
    (seconds: number, size: SceneSize) => {
      const t = clamp((seconds - HOLD) / LENGTH[flight.kind]);
      if (t === 1) finish();
      began.current ??= size;
      return [flightPose(flight.kind, flight.from, t, size, paperNow(), began.current)];
    },
    [flight, finish, paperNow],
  );
  if (gone) return null;
  return createPortal(
    // The page hides its paper by the class, so it comes only with the first picture.
    <div ref={overlay} className={started ? 'flight-overlay' : 'flight-wait'} aria-hidden="true">
      <SheetScene
        invoice={flight.invoice}
        logo={flight.logo}
        stamp={flight.stamp}
        frame={frame}
        onFail={finish}
        onStart={() => setStarted(true)}
      />
    </div>,
    document.body,
  );
}
