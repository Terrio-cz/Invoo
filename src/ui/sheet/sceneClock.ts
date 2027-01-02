/** The time of a scene: it runs only while frames are drawn. */
export interface SceneClock {
  /** The picture is on the sheet; before that there is nothing to draw. */
  printed: boolean;
  seconds: number;
  /** When the last frame was, ms; none after a pause. */
  last: number | undefined;
}

/** A slow frame moves the scene on by no more than this, so it never jumps. */
const LONGEST_FRAME = 0.05;

export const STOPPED: SceneClock = { printed: false, seconds: 0, last: undefined };

/** The frame at `now` ms, or without a time a redraw where it stands; null: draw nothing. */
export function tick(clock: SceneClock, now?: number): SceneClock | null {
  // A sheet without its picture would flash white.
  if (!clock.printed) return null;
  if (now === undefined) return clock;
  const passed = (now - (clock.last ?? now)) / 1000;
  return { ...clock, seconds: clock.seconds + Math.min(passed, LONGEST_FRAME), last: now };
}

/** Hidden or off the screen: the time until the next frame does not count. */
export const paused = (clock: SceneClock): SceneClock => ({ ...clock, last: undefined });
