import { describe, expect, it } from 'vitest';
import { follow, type Follow } from './follow';

/** The values shown, one a frame, while the targets are held for `seconds` each. */
function shown(targets: number[], seconds = 0.5, fps = 60): number[] {
  let state: Follow | undefined = follow(undefined, 0, 0);
  return targets.flatMap((target) =>
    Array.from({ length: Math.round(seconds * fps) }, () => (state = follow(state, target, 1 / fps)).shown),
  );
}
const steps = (values: number[]) => values.map((value, i) => value - (values[i - 1] ?? 0));

describe('follow', () => {
  it('spreads one wheel notch over many frames, one way, and arrives within half a second', () => {
    const way = shown([1]);
    expect(Math.max(...steps(way))).toBeLessThan(0.15);
    expect(Math.min(...steps(way))).toBeGreaterThanOrEqual(0);
    expect(way.at(-1)).toBeGreaterThan(0.97);
    expect(way.at(-1)).toBeLessThanOrEqual(1);
  });

  it('never leaves the range of its targets when the wheel turns back', () => {
    const way = shown([1, 0, 1], 0.15);
    expect(Math.min(...way)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...way)).toBeLessThanOrEqual(1);
  });

  it('goes the same way at 60 and at 120 frames a second', () => {
    expect(shown([1], 0.2, 60).at(-1)).toBeCloseTo(shown([1], 0.2, 120).at(-1)!, 2);
  });
});
