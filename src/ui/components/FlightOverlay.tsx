import { useEffect } from 'react';
import type { Flight } from '../sheet/FlightScene';
import { useCalmMotion } from '../useCalmMotion';
import { useLazyModule } from '../useLazyModule';

export type { Flight };

const loadScene = () => import('../sheet/FlightScene');
/** A flight that starts later than this after the click comes out of nowhere: the page has moved on. */
const PATIENCE_MS = 500;

/**
 * The flight of an invoice over the page. It is a picture only: without motion, or when its code does not load, it is
 * over at once and the page stays as it is. Code that comes late counts as not loading.
 */
export function FlightOverlay({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  const calm = useCalmMotion();
  const { module, failed } = useLazyModule(calm ? null : loadScene);
  const skipped = calm || failed;
  useEffect(() => {
    if (skipped) onDone();
  }, [skipped, onDone]);
  const waiting = !skipped && !module;
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(onDone, PATIENCE_MS);
    return () => window.clearTimeout(timer);
  }, [waiting, onDone]);
  if (skipped || !module) return null;
  return <module.FlightScene flight={flight} onDone={onDone} />;
}
