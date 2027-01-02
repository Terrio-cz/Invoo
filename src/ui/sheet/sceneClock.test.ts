import { describe, expect, it } from 'vitest';
import { paused, STOPPED, tick, type SceneClock } from './sceneClock';

const PRINTED: SceneClock = { ...STOPPED, printed: true };
/** The clock after frames at these moments, ms. */
const after = (clock: SceneClock, ...frames: number[]) => frames.reduce((c, now) => tick(c, now)!, clock);

describe('the clock of a scene', () => {
  it('draws nothing before the picture is printed', () => {
    expect(tick(STOPPED, 1000)).toBeNull();
    expect(tick(STOPPED)).toBeNull();
  });

  it('starts at zero with the first frame and counts the frames after it', () => {
    expect(after(PRINTED, 1000).seconds).toBe(0);
    expect(after(PRINTED, 1000, 1016, 1032).seconds).toBeCloseTo(0.032);
  });

  it('moves on by 0.05 s at most over a long frame', () => {
    expect(after(PRINTED, 1000, 3000).seconds).toBeCloseTo(0.05);
  });

  it('does not count the time of a pause', () => {
    const before = after(PRINTED, 1000, 1016);
    expect(after(paused(before), 60000).seconds).toBeCloseTo(0.016);
  });
});
