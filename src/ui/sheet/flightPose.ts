import { between, clamp, FLAT, FLYING, smooth } from './pose';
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

/** The sheet lying on the invoice of the page. */
function resting(from: FlightBox, { width, height }: SceneSize): SheetPose {
  const unit = height / VIEW_HEIGHT;
  const seen = Math.min(from.top + from.height, height) - Math.max(from.top, 0);
  // An invoice below the fold plays in the middle of the screen instead.
  const box =
    seen > height * 0.35
      ? from
      : { left: width * 0.14, top: height * 0.16, width: width * 0.72, height: width * 0.72 * Math.SQRT2 };
  return {
    ...FLAT,
    x: (box.left + box.width / 2 - width / 2) / unit,
    y: -(box.top + Math.min(box.height, box.width * Math.SQRT2) / 2 - height / 2) / unit,
    scale: box.width / 2 / unit,
    shadow: 0.7,
  };
}

/** The sheet at a moment of the flight, t from 0 to 1. */
export function flightPose(kind: FlightKind, from: FlightBox, t: number, size: SceneSize): SheetPose {
  const flat = resting(from, size);
  const small = Math.min(flat.scale, size.half * 0.62) * 0.62;
  const folded: SheetPose = {
    ...FLYING,
    x: clamp(flat.x, -size.half * 0.5, size.half * 0.35),
    y: clamp(flat.y, -0.5, 0.3),
    scale: small,
    heading: -0.85,
    pitch: -0.8,
    shadow: 0.8,
  };
  if (kind === 'send') {
    if (t < 0.6) {
      const pose = between(flat, folded, smooth(t, 0.05, 0.6));
      return {
        ...pose,
        fold: 3 * clamp((t - 0.06) / 0.52),
        bend: 0.25 * smooth(t, 0, 0.08) * (1 - smooth(t, 0.08, 0.16)),
      };
    }
    const go = clamp((t - 0.6) / 0.4);
    const far = go * go;
    return {
      ...folded,
      // It leans back before it goes, as from a hand.
      x: folded.x - Math.sin(Math.min(1, go * 3) * Math.PI) * 0.12 + far * size.half * 2.6,
      y: folded.y + far * 1.9 + go * 0.15,
      scale: small * (1 - far * 0.45),
      heading: -0.85 - go * 0.45,
      pitch: -0.8 - go * 0.25,
      roll: FLYING.roll + Math.sin(go * 5) * 0.14,
      shadow: 0.8 * (1 - go),
    };
  }
  if (t < 0.45) {
    const come = 1 - (1 - t / 0.45) ** 2;
    return {
      ...folded,
      x: -size.half * 1.7 + (folded.x + size.half * 1.7) * come,
      y: 1.5 + (folded.y - 1.5) * come,
      heading: -1.75 + 0.9 * come,
      scale: small * (0.6 + 0.4 * come),
      roll: FLYING.roll - Math.sin(come * 4) * 0.12,
      page: 1,
      shadow: 0.8 * come,
    };
  }
  const open = clamp((t - 0.45) / 0.55);
  return { ...between(folded, flat, smooth(open, 0.05, 1)), fold: 3 * (1 - clamp(open / 0.9)), page: 1 };
}
