import { describe, expect, it } from 'vitest';
import { flightPose } from './flightPose';
import { VIEW_HEIGHT } from './sheetRenderer';

const SIZE = { width: 1000, height: 800, half: (VIEW_HEIGHT / 2) * 1.25 };
const PAGE = { left: 100, top: 100, width: 400, height: 566 };
const UNIT = SIZE.height / VIEW_HEIGHT;

describe('flightPose', () => {
  it('leaves from the invoice on the page, flat, and ends folded outside the window', () => {
    const start = flightPose('send', PAGE, 0, SIZE);
    expect(start.fold).toBe(0);
    // The sheet is 2 wide, so its scale is half of the invoice's width in world units.
    expect(start.scale).toBeCloseTo(200 / UNIT);
    expect(start.x).toBeCloseTo(-200 / UNIT);
    const end = flightPose('send', PAGE, 1, SIZE);
    expect(end.fold).toBe(3);
    expect(end.x).toBeGreaterThan(SIZE.half);
  });

  it('comes in as a plane with the stamp and ends flat on the invoice', () => {
    const start = flightPose('land', PAGE, 0, SIZE);
    expect(start).toMatchObject({ fold: 3, page: 1 });
    expect(start.x).toBeLessThan(-SIZE.half);
    const end = flightPose('land', PAGE, 1, SIZE);
    expect(end).toMatchObject({ fold: 0, page: 1 });
    expect(end.x).toBeCloseTo(-200 / UNIT);
    expect(end.scale).toBeCloseTo(200 / UNIT);
  });

  it('plays in the middle of the window when the invoice lies below it', () => {
    expect(flightPose('send', { ...PAGE, top: 900 }, 0, SIZE).x).toBeCloseTo(0);
  });
});
