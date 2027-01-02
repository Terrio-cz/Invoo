import { along, clamp, FLAT, FLYING, floating, noseAlong, smooth } from './pose';
import type { SceneSize } from './SheetScene';
import { VIEW_HEIGHT, type SheetPose } from './sheetRenderer';

/** Between these places on the story the plane runs its route across the sky. */
export const FLIGHT = { from: 2.15, to: 3.55 };
/** Between these the stamp comes onto the sheet: it is a plane then, and shows on it, so it does not pop up. */
const STAMP = { from: 3.15, to: 3.45 };
/** How far it rolls into the curve at the middle of the way. */
const BANK = 0.35;
/** Between these parts of the way the nose comes down. */
const LEVEL = { from: 0.25, to: 0.65 };
/** A sheet that does not fit under the words goes on below the screen instead of shrinking further. */
const SMALLEST = 0.36;

/** A phone or a tablet held upright: the words are above, the sheet below them. The styles have the same limit. */
export const upright = ({ width, height }: SceneSize) => width <= 760 || width / height <= 0.95;

/** Where the plane is on its way, 0 to 1. */
export function route(t: number, { half }: SceneSize, narrow: boolean): { x: number; y: number } {
  const from = narrow ? -half * 0.45 : half * 0.3;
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

/** Where the sheet rests beside the words of each place; the flight is laid over this. */
function stops(size: SceneSize, ceiling: number): [number, SheetPose][] {
  const narrow = upright(size);
  const x = narrow ? 0 : size.half * 0.5;
  const s = narrow ? 0.62 : 1.02;
  const y = narrow ? -1.02 : -0.06;
  const first = narrow ? underWords(y, s, ceiling) : { y, scale: s };
  const plane = { ...FLYING, x, y: y + 0.05, scale: s * 0.98, heading: -0.95, pitch: -0.85, shadow: 0.8 };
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
    [2, plane],
    [3.35, plane],
    [4, { ...FLAT, x, y, scale: s, roll: 0.32, pitch: -0.18, heading: -0.09, bend: 0.4 }],
  ];
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const flown = (at: number) => smooth(at, FLIGHT.from, FLIGHT.to);
// The phases overlap: it swings into the climb and curves out of the dive instead of stopping between them.
const away = (at: number) => smooth(at, 1.8, 2.5) - smooth(at, 3.2, 3.9);

/** Where the plane is at a place of the story, without its breathing. The trail is drawn from it. */
export function placeAt(at: number, size: SceneSize, ceiling = Infinity): { x: number; y: number } {
  const rest = along(stops(size, ceiling), at);
  const air = route(flown(at), size, upright(size));
  const w = away(at);
  return { x: mix(rest.x, air.x, w), y: mix(rest.y, air.y, w) };
}

/**
 * The sheets at a place of the story. `ceiling`: how high, in world units, the sheet may reach at the sentence when
 * the screen is held upright.
 */
export function storySheets(at: number, seconds: number, size: SceneSize, ceiling = Infinity): SheetPose[] {
  const narrow = upright(size);
  const rest = along(stops(size, ceiling), at);
  const t = flown(at);
  const here = route(t, size, narrow);
  const next = route(t + 0.001, size, narrow);
  // It takes the looks of a far plane a little later than it sets off, so that it is still large beside "Pošleš ji".
  const far = smooth(at, 2, 2.6) - smooth(at, 3.2, 3.9);
  const nose = smooth(at, 2.05, 2.5) - smooth(at, 3.3, 3.9);
  const turn = noseAlong(next.x - here.x, next.y - here.y) - rest.heading;
  const pose: SheetPose = {
    ...rest,
    ...placeAt(at, size, ceiling),
    scale: mix(rest.scale, narrow ? 0.3 : 0.44, far),
    roll: mix(rest.roll, FLYING.roll + BANK * Math.sin(Math.PI * t) ** 2, far),
    // Banked and levelled like this the wing shows its face; otherwise it is seen from its edge.
    pitch: mix(rest.pitch, FLYING.pitch + 0.3 * smooth(t, LEVEL.from, LEVEL.to), far),
    heading: rest.heading + Math.atan2(Math.sin(turn), Math.cos(turn)) * nose,
    shadow: mix(rest.shadow ?? 0, 0.4, far),
    page: at >= STAMP.to ? 1 : 0,
  };
  const sheet = floating(pose, seconds, 1 - 0.4 * far);
  const stamped = smooth(at, STAMP.from, STAMP.to);
  // The stamped picture is laid over the plain one until it has taken its place.
  return stamped > 0 && stamped < 1 ? [sheet, { ...sheet, page: 1, alpha: stamped, shadow: 0 }] : [sheet];
}
