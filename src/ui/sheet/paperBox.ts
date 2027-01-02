import type { FlightBox } from './flightPose';

/**
 * Where the invoice lies on the page: its box on the screen without the shift a style gives it at the moment.
 * `transform` is the computed one of the element that is shifted, "none" or "matrix(a, b, c, d, x, y)".
 */
export function paperBox({ left, top, width, height }: FlightBox, transform: string): FlightBox {
  const [x = 0, y = 0] = transform === 'none' ? [] : transform.slice(0, -1).split(',').slice(-2).map(Number);
  return { left: left - x, top: top - y, width, height };
}
