import { between, clamp, FLAT, FLYING, noseAlong, ramp, smooth } from './pose';
import type { SceneSize } from './SheetScene';
import { VIEW_HEIGHT, type SheetPose } from './sheetRenderer';

/** send = the invoice folds and leaves; land = it comes back and opens with its stamp. */
export type FlightKind = 'send' | 'land';

/** Where the invoice lies on the page, in pixels of the window. */
export interface FlightBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** An invoice below the fold plays in the middle of the window instead. */
const onPaper = (from: FlightBox, { height }: SceneSize) =>
  Math.min(from.top + from.height, height) - Math.max(from.top, 0) > height * 0.35;

/** The flat sheet lying on the invoice of the page, or in the middle of the window. */
function resting(box: FlightBox, { width, height }: SceneSize): SheetPose {
  const unit = height / VIEW_HEIGHT;
  return {
    ...FLAT,
    x: (box.left + box.width / 2 - width / 2) / unit,
    y: -(box.top + Math.min(box.height, box.width * Math.SQRT2) / 2 - height / 2) / unit,
    scale: box.width / 2 / unit,
    shadow: 0.7,
  };
}

/** An A4 box in the middle that fits the window. */
function middle({ width, height }: SceneSize): FlightBox {
  const wide = Math.min(width * 0.72, (height * 0.74) / Math.SQRT2);
  const tall = wide * Math.SQRT2;
  return { left: (width - wide) / 2, top: (height - tall) / 2, width: wide, height: tall };
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** It folds, and while it still folds it leans back and goes, as from a hand. */
function leaving(flat: SheetPose, folded: SheetPose, t: number, size: SceneSize): SheetPose {
  const pose = between(flat, folded, smooth(t, 0.05, 0.6));
  const u = clamp((t - 0.5) / 0.5);
  // Below zero at first: the lean back.
  const s = u * u * (1.8 * u - 0.8);
  const ahead = size.half * 2.6;
  const rise = 2.05;
  const turn = noseAlong(ahead, rise * (1.5 - s)) - pose.heading;
  return {
    ...pose,
    x: pose.x + ahead * s,
    y: pose.y + rise * (1.5 * s - 0.5 * s * s),
    heading: pose.heading + turn * smooth(t, 0.45, 0.7),
    scale: pose.scale * (1 - 0.45 * smooth(u, 0.3, 1)),
    pitch: pose.pitch - 0.25 * smooth(u, 0, 1),
    roll: pose.roll + 0.14 * Math.sin(Math.PI * u) ** 2,
    shadow: (pose.shadow ?? 0) * (1 - smooth(u, 0, 1)),
    fold: 3 * ramp((t - 0.04) / 0.54),
    bend: 0.25 * smooth(t, 0, 0.08) * (1 - smooth(t, 0.08, 0.16)),
  };
}

/** It comes along a curve, fast and slowing, and opens before it has arrived. */
function arriving(flat: SheetPose, folded: SheetPose, t: number, size: SceneSize): SheetPose {
  const come = 1 - (1 - clamp(t / 0.72)) ** 2;
  const start = { x: -size.half * 1.7, y: 1.5 };
  const drop = start.y - folded.y;
  const route: SheetPose = {
    ...folded,
    x: mix(start.x, folded.x, come),
    y: folded.y + drop * (1 - come) ** 2,
    heading: noseAlong(folded.x - start.x, -2 * drop * (1 - come)),
    scale: folded.scale * (0.6 + 0.4 * come),
    roll: folded.roll - 0.12 * Math.sin(Math.PI * come) ** 2,
    shadow: 0.8 * come,
  };
  const down = between(route, flat, smooth(t, 0.3, 1));
  return {
    ...down,
    heading: mix(route.heading, flat.heading, smooth(t, 0.35, 0.95)),
    fold: 3 * (1 - ramp((t - 0.45) / 0.5)),
    page: 1,
  };
}

/**
 * The sheet at a moment of the flight, t from 0 to 1. `now` is where the invoice lies on the page at this moment,
 * `start` the window the flight began in: where it plays is decided there once.
 */
export function flightPose(
  kind: FlightKind,
  from: FlightBox,
  t: number,
  size: SceneSize,
  now = from,
  start = size,
): SheetPose {
  const paper = onPaper(from, start);
  const flat = resting(paper ? now : middle(size), size);
  const folded: SheetPose = {
    ...FLYING,
    x: clamp(flat.x, -size.half * 0.5, size.half * 0.35),
    y: clamp(flat.y, -0.5, 0.3),
    scale: Math.min(flat.scale, size.half * 0.62) * 0.62,
    heading: -0.85,
    pitch: -0.8,
    shadow: 0.8,
  };
  const pose = kind === 'send' ? leaving(flat, folded, t, size) : arriving(flat, folded, t, size);
  // With no paper to change places with, it fades in or out.
  const alpha = paper ? 1 : kind === 'send' ? smooth(t, 0, 0.08) : 1 - smooth(t, 0.9, 1);
  return { ...pose, alpha };
}
