import { describe, expect, it } from 'vitest';
import { paperBox } from './paperBox';

describe('paperBox', () => {
  it('is where the paper is seen now, after a scroll or a resize', () => {
    const seen = { left: 20, top: -180, width: 320, height: 452 };
    expect(paperBox(seen, 'none')).toEqual(seen);
  });

  it('takes off the shift of the hidden paper, so a scroll before it stays', () => {
    // Scrolled by 100 px since the click at top 110, and shifted down by 26 px by the style.
    const seen = { left: 980, top: 36, width: 600, height: 849 };
    expect(paperBox(seen, 'matrix(1, 0, 0, 1, 0, 26)')).toEqual({ left: 980, top: 10, width: 600, height: 849 });
  });
});
