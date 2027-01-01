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
/** The first frames wait for the picture of the invoice. */
const HOLD = 0.12;

/** The invoice in the air above the page: once, for a moment, with nothing to press. */
export function FlightScene({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  const [gone, setGone] = useState(false);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  const finish = useCallback(() => {
    setGone(true);
    done.current();
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(finish, (LENGTH[flight.kind] + HOLD) * 1000);
    return () => window.clearTimeout(timer);
  }, [finish, flight.kind]);

  const frame = useCallback(
    (seconds: number, size: SceneSize) => [
      flightPose(flight.kind, flight.from, clamp((seconds - HOLD) / LENGTH[flight.kind]), size),
    ],
    [flight],
  );
  if (gone) return null;
  return createPortal(
    <div className="flight-overlay" aria-hidden="true">
      <SheetScene invoice={flight.invoice} logo={flight.logo} stamp={flight.stamp} frame={frame} onFail={finish} />
    </div>,
    document.body,
  );
}
