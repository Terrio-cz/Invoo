import type { SceneSize } from './SheetScene';
import { FLIGHT, placeAt } from './storyPose';

/** How finely the way is walked, in places of the story. */
const STEP = 0.02;

/** The plane backs up before it climbs; the trail begins where it turns, searched up to this place. */
const TURNED_BY = 2.7;

/**
 * The way the plane has flown, from where it turned to climb to its tail, in world units. The start and the points on
 * the way stay put, so the dashes do not crawl. `scale` is the plane's.
 */
export function trailPoints(
  at: number,
  scale: number,
  size: SceneSize,
  ceiling = Infinity,
): { x: number; y: number }[] {
  const end = Math.min(at, FLIGHT.to);
  // Searched on a fixed range, so that the start does not move with `at`.
  const early = Array.from({ length: Math.round((TURNED_BY - FLIGHT.from) / STEP) + 1 }, (_, i) =>
    placeAt(FLIGHT.from + i * STEP, size, ceiling),
  );
  const first = early.reduce((left, point, i) => (point.x < early[left]!.x ? i : left), 0);
  const start = FLIGHT.from + first * STEP;
  if (end <= start) return [];
  const points = [early[first]!];
  for (let i = first + 1; FLIGHT.from + i * STEP < end; i += 1)
    points.push(placeAt(FLIGHT.from + i * STEP, size, ceiling));
  points.push(placeAt(end, size, ceiling));
  // The tail is this far behind the middle of the sheet, along the way.
  let behind = 0.8 * Math.SQRT2 * scale;
  while (points.length > 1) {
    const [a, b] = [points[points.length - 2]!, points[points.length - 1]!];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    points.pop();
    if (length > behind) {
      const keep = 1 - behind / length;
      points.push({ x: a.x + (b.x - a.x) * keep, y: a.y + (b.y - a.y) * keep });
      return points;
    }
    behind -= length;
  }
  return [];
}
