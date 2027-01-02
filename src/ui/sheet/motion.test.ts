import { describe, expect, it } from 'vitest';
import { flightPose, type FlightKind } from './flightPose';
import { VIEW_HEIGHT, type SheetPose } from './sheetRenderer';
import { storySheets } from './storyPose';
import { trailPoints } from './trail';

const size = (width: number, height: number) => ({ width, height, half: (VIEW_HEIGHT / 2) * (width / height) });
const WIDE = size(1920, 1000);
const NARROW = size(390, 844);

const PAPER = {
  wide: { left: 980, top: 110, width: 600, height: 849 },
  narrow: { left: 16, top: 300, width: 358, height: 506 },
};

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const eased = (value: number) => clamp(value) ** 2 * (3 - 2 * clamp(value));
const DRAWN = ['x', 'y', 'scale', 'roll', 'pitch', 'heading', 'bend', 'shadow', 'alpha'] as const;

/** Everything the renderer draws of these sheets, the three fold angles as the shader eases them. */
function drawn([sheet, over]: readonly SheetPose[]): Record<string, number> {
  const pose = sheet!;
  return {
    ...Object.fromEntries(DRAWN.map((key) => [key, pose[key] ?? 1])),
    corners: eased(pose.fold),
    sides: eased(pose.fold - 1),
    wings: eased(pose.fold - 2),
    stamp: over?.alpha ?? pose.page ?? 0,
  };
}

/** Walks a movement in small steps and names what jumps, in value or in speed. */
function walk(sheets: (at: number) => readonly SheetPose[], to: number): string[] {
  const STEPS = 4000;
  const step = to / STEPS;
  const rows = Array.from({ length: STEPS + 1 }, (_, i) => drawn(sheets(i * step)));
  return Object.keys(rows[0]!).flatMap((key) => {
    const values = rows.map((row) => row[key]!);
    const jump = values.findIndex((value, i) => i > 0 && Math.abs(value - values[i - 1]!) > 0.03);
    const kink = values.findIndex(
      (value, i) => i > 1 && Math.abs(value - 2 * values[i - 1]! + values[i - 2]!) / step > 0.5,
    );
    return [
      ...(jump < 0 ? [] : [`${key} jumps at ${(jump * step).toFixed(3)}`]),
      ...(kink < 0 ? [] : [`${key} changes speed at once at ${(kink * step).toFixed(3)}`]),
    ];
  });
}

describe('the movement of the story', () => {
  it.each([
    ['a wide screen', WIDE],
    ['a phone', NARROW],
    ['a screen just upright', size(950, 1000)],
    ['a screen just wide', size(960, 1000)],
  ])('has no jump on %s', (_, screen) => {
    expect(walk((at) => storySheets(at, 0, screen), 4)).toEqual([]);
  });

  it.each([
    ['a wide screen', WIDE],
    ['a phone', NARROW],
  ])('points the nose the way it flies across the sky on %s', (_, screen) => {
    const off = Array.from({ length: 71 }, (_, i) => {
      const at = 2.5 + i * 0.01;
      const [here, next] = [storySheets(at, 0, screen)[0]!, storySheets(at + 0.001, 0, screen)[0]!];
      const way = Math.atan2(next.y - here.y, next.x - here.x);
      const nose = Math.atan2(Math.cos(here.heading), -Math.sin(here.heading));
      return Math.abs(Math.atan2(Math.sin(way - nose), Math.cos(way - nose)));
    });
    expect(Math.max(...off)).toBeLessThan(0.2);
  });

  it.each([
    ['a wide screen', WIDE],
    ['a phone', NARROW],
  ])('shows the face of the wing, not its edge, across the sky on %s', (_, screen) => {
    // How squarely the sheet's normal looks at the camera, which is at (0, 0, 8).
    const facing = Array.from({ length: 181 }, (_, i) => {
      const { x, y, roll, pitch, heading } = storySheets(2 + i * 0.01, 0, screen)[0]!;
      const normal = [
        Math.cos(heading) * Math.sin(roll) + Math.sin(heading) * Math.sin(pitch) * Math.cos(roll),
        Math.sin(heading) * Math.sin(roll) - Math.cos(heading) * Math.sin(pitch) * Math.cos(roll),
        Math.cos(pitch) * Math.cos(roll),
      ] as const;
      return (-x * normal[0] - y * normal[1] + 8 * normal[2]) / Math.hypot(x, y, 8);
    });
    expect(Math.min(...facing)).toBeGreaterThanOrEqual(0.38);
  });

  it.each([
    ['a wide screen', WIDE],
    ['a phone', NARROW],
  ])('begins the trail where the plane turned to climb, without a hook, on %s', (_, screen) => {
    const [first, ...rest] = trailPoints(3.4, 0.44, screen);
    expect(rest.filter((point) => point.x < first!.x)).toEqual([]);
  });

  it('never stands still from the fold to the opening on a wide screen', () => {
    const speeds = Array.from({ length: 256 }, (_, i) => {
      const at = 1.35 + i * 0.01;
      const [a, b] = [drawn(storySheets(at, 0, WIDE)), drawn(storySheets(at + 0.001, 0, WIDE))];
      return (
        ['x', 'y', 'roll', 'pitch', 'heading', 'corners', 'wings'].reduce(
          (sum, key) => sum + Math.abs(b[key]! - a[key]!),
          0,
        ) / 0.001
      );
    });
    expect(Math.min(...speeds)).toBeGreaterThan(0.1);
  });

  it('leaves a trail from one fixed place whose end moves on without steps', () => {
    const trails = Array.from({ length: 1001 }, (_, i) => trailPoints(2.7 + i * 0.001, 0.44, WIDE));
    expect(new Set(trails.map((points) => JSON.stringify(points[0]))).size).toBe(1);
    const ends = trails.map((points) => points.at(-1)!);
    const longest = Math.max(...ends.slice(1).map((end, i) => Math.hypot(end.x - ends[i]!.x, end.y - ends[i]!.y)));
    expect(longest).toBeLessThan(0.02);
  });
});

describe('the movement of a flight', () => {
  const below = (box: typeof PAPER.wide) => ({ ...box, top: 2000 });

  it.each<[FlightKind, string, typeof PAPER.wide, typeof WIDE]>([
    ['send', 'wide, on the paper', PAPER.wide, WIDE],
    ['send', 'narrow, on the paper', PAPER.narrow, NARROW],
    ['send', 'wide, in the middle', below(PAPER.wide), WIDE],
    ['send', 'narrow, in the middle', below(PAPER.narrow), NARROW],
    ['land', 'wide, on the paper', PAPER.wide, WIDE],
    ['land', 'narrow, on the paper', PAPER.narrow, NARROW],
    ['land', 'wide, in the middle', below(PAPER.wide), WIDE],
    ['land', 'narrow, in the middle', below(PAPER.narrow), NARROW],
  ])('%s %s has no jump', (kind, _, paper, screen) => {
    expect(walk((t) => [flightPose(kind, paper, t, screen)], 1)).toEqual([]);
  });

  it.each<[FlightKind, number]>([
    ['send', 0],
    ['land', 1],
  ])('%s lies flat where the invoice is now at its flat end', (kind, t) => {
    // The page was scrolled by 100 px since the click.
    const now = { ...PAPER.wide, top: 10 };
    const pose = flightPose(kind, PAPER.wide, t, WIDE, now);
    const unit = WIDE.height / VIEW_HEIGHT;
    expect(pose.x).toBeCloseTo((980 + 300 - 960) / unit);
    expect(pose.y).toBeCloseTo(-(10 + 424.26 - 500) / unit);
    expect(pose.scale).toBeCloseTo(300 / unit);
    expect(pose.fold).toBe(0);
    expect(pose.roll).toBeCloseTo(0);
    expect(pose.pitch).toBeCloseTo(0);
    expect(pose.heading).toBeCloseTo(0);
  });

  it.each<[FlightKind, number]>([
    ['send', 0.3],
    ['send', 0.5],
    ['land', 0.4],
    ['land', 0.8],
  ])('%s keeps the plane in the window when the phone is turned at %d', (kind, t) => {
    const turned = size(844, 390);
    const now = { left: 200, top: 40, width: 444, height: 628 };
    const pose = flightPose(kind, PAPER.narrow, t, turned, now, NARROW);
    expect(Math.abs(pose.x)).toBeLessThan(turned.half);
    expect(Math.abs(pose.y)).toBeLessThan(VIEW_HEIGHT / 2);
  });
});
