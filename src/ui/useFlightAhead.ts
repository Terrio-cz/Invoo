import { useEffect } from 'react';
import { canDraw3d } from './canDraw3d';

/** How long a browser without `requestIdleCallback` is left to finish the page first. */
const SETTLE_MS = 1000;

function savesData(): boolean {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
}

/**
 * Fetches the code of the flight while the page stands idle, so that it can start with the click. Not for somebody who
 * saves data or cannot be shown the flight anyway.
 */
export function useFlightAhead(mayFly: boolean): void {
  useEffect(() => {
    if (!mayFly || savesData()) return;
    const load = () => {
      // A failure is left to the click, which drops the flight.
      if (canDraw3d()) import('./sheet/FlightScene').catch(() => {});
    };
    if (window.requestIdleCallback) {
      const idle = window.requestIdleCallback(load);
      return () => window.cancelIdleCallback(idle);
    }
    const timer = window.setTimeout(load, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [mayFly]);
}
