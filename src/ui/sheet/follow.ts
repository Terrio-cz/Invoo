/** A value that glides after another: two equal lags in a row, which arrive without swinging past. */
export interface Follow {
  near: number;
  shown: number;
}

/** Seconds of each lag. */
const SOFT = 0.09;

/** `dt` seconds later, on the way to `target`; without a state it starts there. */
export function follow(state: Follow | undefined, target: number, dt: number): Follow {
  if (!state) return { near: target, shown: target };
  const keep = Math.exp(-dt / SOFT);
  const near = state.near - target;
  // Solved exactly, so that the frame rate does not change the way.
  return { near: target + near * keep, shown: target + (state.shown - target + (near * dt) / SOFT) * keep };
}
