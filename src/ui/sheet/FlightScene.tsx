import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Invoice } from '../../domain/invoice';
import { flightPose, type FlightBox, type FlightKind } from './flightPose';
import { paperBox } from './paperBox';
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
/** This long without a frame and the flight is over: lost frames must not leave a plane hanging. */
const STALLED_MS = 1500;

/** The invoice in the air above the page: once, for a moment, with nothing to press. */
export function FlightScene({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  const [gone, setGone] = useState(false);
  const [started, setStarted] = useState(false);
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
  const watchdog = useRef<number | undefined>(undefined);
  const awaitFrame = useCallback(() => {
    window.clearTimeout(watchdog.current);
    watchdog.current = window.setTimeout(finish, STALLED_MS);
  }, [finish]);
  useEffect(() => {
    // Nobody sees a hidden tab; on the way back the paper is simply there.
    const unseen = () => {
      if (document.hidden) finish();
    };
    unseen();
    awaitFrame();
    document.addEventListener('visibilitychange', unseen);
    return () => {
      window.clearTimeout(watchdog.current);
      document.removeEventListener('visibilitychange', unseen);
    };
  }, [finish, awaitFrame]);

  /** Where the invoice lies now: the page may have been scrolled or turned since the click. */
  const paperNow = useCallback((): FlightBox => {
    // The same elements detail.css shifts and hides while the overlay is there.
    const paper = document.querySelector('.case__paper .paper');
    const holder = paper?.closest('.case__paper');
    if (!paper || !holder) return flight.from;
    return paperBox(paper.getBoundingClientRect(), getComputedStyle(holder).transform);
  }, [flight]);

  const frame = useCallback(
    (seconds: number, size: SceneSize) => {
      const t = clamp((seconds - HOLD) / LENGTH[flight.kind]);
      awaitFrame();
      if (t === 1) finish();
      began.current ??= size;
      return [flightPose(flight.kind, flight.from, t, size, paperNow(), began.current)];
    },
    [flight, finish, paperNow, awaitFrame],
  );
  if (gone) return null;
  return createPortal(
    // The page hides its paper by the class, so it comes only with the first picture.
    <div className={started ? 'flight-overlay' : 'flight-wait'} aria-hidden="true">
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
