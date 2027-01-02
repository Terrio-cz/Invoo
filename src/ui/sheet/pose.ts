import type { SheetPose } from './sheetRenderer';

export const FLAT: SheetPose = {
  x: 0,
  y: 0,
  z: 0,
  scale: 1,
  roll: 0,
  pitch: 0,
  heading: 0,
  fold: 0,
  bend: 0,
  shadow: 1,
};
/** A finished plane flying to the right, seen from above its wing. */
export const FLYING: SheetPose = { ...FLAT, roll: -0.38, pitch: -0.98, heading: -1.16, fold: 3, shadow: 0.5 };

export const clamp = (value: number, from = 0, to = 1) => Math.min(to, Math.max(from, value));
export const smooth = (value: number, from: number, to: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** 0 to 1 with soft ends and a constant speed between them, for folding. */
export function ramp(value: number, soft = 0.2): number {
  const t = clamp(value);
  const speed = 1 / (1 - soft);
  if (t < soft) return (speed * t * t) / (2 * soft);
  if (t > 1 - soft) return 1 - (speed * (1 - t) ** 2) / (2 * soft);
  return speed * (t - soft / 2);
}

/** The heading whose nose points this way on the screen, y up; the nose is the sheet's +y axis. */
export const noseAlong = (dx: number, dy: number) => Math.atan2(dy, dx) - Math.PI / 2;

const NUMBERS = ['x', 'y', 'z', 'scale', 'roll', 'pitch', 'heading', 'fold', 'bend'] as const;

/** The pose between two poses. */
export function between(a: SheetPose, b: SheetPose, t: number): SheetPose {
  const pose = { ...(t < 0.5 ? a : b) };
  for (const key of NUMBERS) pose[key] = a[key] + (b[key] - a[key]) * t;
  pose.shadow = (a.shadow ?? 0) + ((b.shadow ?? 0) - (a.shadow ?? 0)) * t;
  pose.alpha = (a.alpha ?? 1) + ((b.alpha ?? 1) - (a.alpha ?? 1)) * t;
  return pose;
}

type Stop = readonly [place: number, pose: SheetPose];

/**
 * The speed of a value as it passes a stop (Fritsch-Carlson): none at the ends and where it turns back, so that it
 * never leaves the range of its stops.
 */
function passing(places: number[], values: number[], i: number): number {
  const [x0, x1, x2] = [places[i - 1], places[i], places[i + 1]];
  const [y0, y1, y2] = [values[i - 1], values[i], values[i + 1]];
  if (x0 === undefined || x1 === undefined || x2 === undefined) return 0;
  if (y0 === undefined || y1 === undefined || y2 === undefined) return 0;
  const [h0, h1] = [x1 - x0, x2 - x1];
  const [d0, d1] = [(y1 - y0) / h0, (y2 - y1) / h1];
  if (d0 * d1 <= 0) return 0;
  const [w0, w1] = [2 * h1 + h0, h1 + 2 * h0];
  return (w0 + w1) / (w0 / d0 + w1 / d1);
}

/** The pose at `at` on a row of stops ordered by their place: it moves through a stop without stopping there. */
export function along(stops: readonly Stop[], at: number): SheetPose {
  const after = stops.findIndex(([place]) => place >= at);
  const last = stops.at(-1);
  if (after === -1) return last ? last[1] : FLAT;
  const next = stops[after];
  const before = stops[after - 1];
  if (!next) return FLAT;
  if (!before) return next[1];
  const h = next[0] - before[0];
  const t = (at - before[0]) / h;
  const places = stops.map(([place]) => place);
  const track = (read: (pose: SheetPose) => number) => {
    const values = stops.map(([, pose]) => read(pose));
    const from = read(before[1]);
    const to = read(next[1]);
    return (
      from +
      (to - from) * t * t * (3 - 2 * t) +
      h * t * (1 - t) * (passing(places, values, after - 1) * (1 - t) - passing(places, values, after) * t)
    );
  };
  const pose = { ...(t < 0.5 ? before[1] : next[1]) };
  for (const key of NUMBERS) pose[key] = track((stop) => stop[key]);
  pose.shadow = track((stop) => stop.shadow ?? 0);
  pose.alpha = track((stop) => stop.alpha ?? 1);
  return pose;
}

/** The breathing of a sheet that hangs in the air. */
export function floating(pose: SheetPose, seconds: number, amount = 1): SheetPose {
  return {
    ...pose,
    y: pose.y + Math.sin(seconds * 0.9) * 0.035 * amount,
    roll: pose.roll + Math.sin(seconds * 0.7 + 1) * 0.045 * amount,
    pitch: pose.pitch + Math.cos(seconds * 0.6) * 0.03 * amount,
    // Only a flat sheet curls.
    bend: pose.bend + Math.sin(seconds * 0.8) * 0.12 * amount * (1 - smooth(pose.fold, 0, 0.5)),
  };
}
