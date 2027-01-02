import type { SceneSize } from './SheetScene';
import { FLIGHT, placeAt } from './storyPose';

/** How finely the way is walked, in places of the story. */
const STEP = 0.02;

/**
 * The way the plane has flown, from the start of its climb to its tail, in world units. The start and the points on
 * the way stay put, so the dashes do not crawl. `scale` is the plane's.
 */
export function trailPoints(
  at: number,
  scale: number,
  size: SceneSize,
  ceiling = Infinity,
): { x: number; y: number }[] {
  const end = Math.min(at, FLIGHT.to);
  if (end <= FLIGHT.from) return [];
  const points = [placeAt(FLIGHT.from, size, ceiling)];
  for (let i = 1; FLIGHT.from + i * STEP < end; i += 1) points.push(placeAt(FLIGHT.from + i * STEP, size, ceiling));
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
