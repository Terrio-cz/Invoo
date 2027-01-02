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
const NUMBERS = ['x', 'y', 'z', 'scale', 'roll', 'pitch', 'heading', 'fold', 'bend'] as const;

/** The pose between two poses. */
export function between(a: SheetPose, b: SheetPose, t: number): SheetPose {
  const pose = { ...(t < 0.5 ? a : b) };
  for (const key of NUMBERS) pose[key] = a[key] + (b[key] - a[key]) * t;
  pose.shadow = (a.shadow ?? 0) + ((b.shadow ?? 0) - (a.shadow ?? 0)) * t;
  pose.alpha = (a.alpha ?? 1) + ((b.alpha ?? 1) - (a.alpha ?? 1)) * t;
  return pose;
}

/** The pose at `at` on a row of stops ordered by their place. */
export function along(stops: readonly (readonly [number, SheetPose])[], at: number): SheetPose {
  const after = stops.findIndex(([place]) => place >= at);
  const last = stops.at(-1);
  if (after === -1) return last ? last[1] : FLAT;
  const next = stops[after];
  const before = stops[after - 1];
  if (!next) return FLAT;
  if (!before) return next[1];
  return between(before[1], next[1], smooth(at, before[0], next[0]));
}

/** The breathing of a sheet that hangs in the air. */
export function floating(pose: SheetPose, seconds: number, amount = 1): SheetPose {
  return {
    ...pose,
    y: pose.y + Math.sin(seconds * 0.9) * 0.035 * amount,
    roll: pose.roll + Math.sin(seconds * 0.7 + 1) * 0.045 * amount,
    pitch: pose.pitch + Math.cos(seconds * 0.6) * 0.03 * amount,
    bend: pose.bend + Math.sin(seconds * 0.8) * 0.12 * amount * (pose.fold > 0 ? 0 : 1),
  };
}
