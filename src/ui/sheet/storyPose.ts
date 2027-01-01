import { along, clamp, FLAT, FLYING, floating, smooth } from './pose';
import type { SceneSize } from './SheetScene';
import { VIEW_HEIGHT, type SheetPose } from './sheetRenderer';

/** Between these places on the story the plane crosses the sky. */
export const TAKEOFF = 2.25;
export const LANDING = 3.45;
/** A sheet that does not fit under the words goes on below the screen instead of shrinking further. */
const SMALLEST = 0.36;

/** A phone or a tablet held upright: the words are above, the sheet below them. The styles have the same limit. */
export const upright = ({ width, height }: SceneSize) => width <= 760 || width / height <= 0.95;

/** Where the plane is on its way, 0 to 1. */
export function route(t: number, { half }: SceneSize, narrow: boolean): { x: number; y: number } {
  const from = narrow ? -half * 0.7 : half * 0.1;
  const to = narrow ? half * 0.62 : half * 0.8;
  const x = from + (to - from) * t;
  const low = narrow ? -1.15 : -0.95;
  return { x, y: low + Math.sin(Math.PI * (0.12 + t * 0.72)) * (narrow ? 0.95 : 1.95) - t * 0.15 };
}

// How far above its centre a unit sheet reaches as it lies beside the sentence, its roll and curl included.
const REACH = 1.75;

/** Where the sheet lies under the sentence: lower and smaller when the words reach further down than usual. */
function underWords(y: number, scale: number, ceiling: number): { y: number; scale: number } {
  if (y + scale * REACH <= ceiling) return { y, scale };
  const fitted = clamp((ceiling + VIEW_HEIGHT / 2) / 2.6, SMALLEST, scale);
  return { y: Math.min(y, ceiling - fitted * REACH), scale: fitted };
}

function stops(size: SceneSize, ceiling: number): [number, SheetPose][] {
  const narrow = upright(size);
  const x = narrow ? 0 : size.half * 0.5;
  const s = narrow ? 0.62 : 1.02;
  const y = narrow ? -1.02 : -0.06;
  const at = (t: number) => ({ ...route(t, size, narrow), scale: narrow ? 0.3 : 0.44 });
  const first = narrow ? underWords(y, s, ceiling) : { y, scale: s };
  return [
    [0, { ...FLAT, x, ...first, roll: -0.42, pitch: -0.2, heading: 0.1, bend: 0.55 }],
    [
      1,
      {
        ...FLAT,
        x: narrow ? 0.12 : x + 0.05,
        y: narrow ? -0.84 : 0.72,
        scale: s * (narrow ? 1.45 : 1.62),
        roll: 0.2,
        pitch: -0.24,
        heading: -0.05,
        bend: 0.3,
      },
    ],
    [1.35, { ...FLAT, x, y, scale: s, roll: 0.05, pitch: -0.35, heading: 0, bend: 0.02 }],
    [2, { ...FLYING, x, y: y + 0.05, scale: s * 0.98, heading: -0.95, pitch: -0.85, shadow: 0.8 }],
    [TAKEOFF, { ...FLYING, ...at(0), shadow: 0.4 }],
    [LANDING, { ...FLYING, ...at(1), shadow: 0.4 }],
    [4, { ...FLAT, x, y, scale: s, roll: 0.32, pitch: -0.18, heading: -0.09, bend: 0.4, page: 1 }],
  ];
}

/**
 * The sheets at a place of the story. `ceiling`: how high, in world units, the sheet may reach at the sentence when
 * the screen is held upright.
 */
export function storySheets(at: number, seconds: number, size: SceneSize, ceiling = Infinity): SheetPose[] {
  const narrow = upright(size);
  if (at > TAKEOFF && at < LANDING) {
    const t = smooth(at, TAKEOFF, LANDING);
    const here = route(t, size, narrow);
    const next = route(t + 0.01, size, narrow);
    const climb = Math.atan2(next.y - here.y, next.x - here.x);
    const pose = {
      ...FLYING,
      ...here,
      scale: narrow ? 0.3 : 0.44,
      heading: -1.5 + climb * 0.6,
      roll: -0.38 + Math.sin(t * 9) * 0.12,
      shadow: 0.4,
    };
    return [floating(pose, seconds, 0.6)];
  }
  const pose = along(stops(size, ceiling), at);
  // The stamp is on the sheet before it opens.
  return [floating({ ...pose, page: at >= LANDING ? 1 : 0 }, seconds)];
}
