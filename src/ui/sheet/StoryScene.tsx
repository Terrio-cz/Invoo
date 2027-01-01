import type { RefObject } from 'react';
import type { Invoice } from '../../domain/invoice';
import { smooth } from './pose';
import { SheetScene, type SceneSize } from './SheetScene';
import { VIEW_HEIGHT } from './sheetRenderer';
import { LANDING, route, storySheets, TAKEOFF, upright } from './storyPose';

const TRAIL_POINTS = 60;

export interface StorySceneProps {
  invoice: Invoice;
  stamp: string;
  /** The place on the story, 0 at the sentence. */
  place: RefObject<number>;
  /** The scene around the canvas: it gets where the eyes look and how late it is as CSS properties. */
  box: RefObject<HTMLDivElement | null>;
  trail: RefObject<SVGPathElement | null>;
  /** Where the words beside the sentence end, px from the top of the scene. */
  floor: RefObject<number>;
  onFail: () => void;
}

/** The sheet of the landing story and everything that moves with it. */
export function StoryScene({ invoice, stamp, place, box, trail, floor, onFail }: StorySceneProps) {
  // The scene reads it through a ref, so it needs no memo.
  const frame = (seconds: number, size: SceneSize) => {
    const at = place.current;
    // Room for the gap under the words and for the sheet's breathing.
    const ceiling = (size.height / 2 - floor.current - 16) / (size.height / VIEW_HEIGHT);
    const poses = storySheets(at, seconds, size, ceiling);
    const [pose] = poses;
    const style = box.current?.style;
    if (style && pose) {
      const unit = size.height / VIEW_HEIGHT;
      const narrow = upright(size);
      // The eyes come up from behind the clouds for the flight and look at the plane.
      const eyes = { x: narrow ? size.width * 0.5 : size.width * 0.72, y: size.height * 0.86 };
      const dx = size.width / 2 + pose.x * unit - eyes.x;
      const dy = size.height / 2 - pose.y * unit - eyes.y;
      const far = Math.hypot(dx, dy) || 1;
      style.setProperty('--look-x', (dx / far).toFixed(3));
      style.setProperty('--look-y', (dy / far).toFixed(3));
      style.setProperty('--rise', (smooth(at, 2.1, 2.7) - smooth(at, 3.35, 3.8)).toFixed(3));
      style.setProperty('--evening', (smooth(at, 2.2, 3) - smooth(at, 3.3, 3.9)).toFixed(3));
      const flown = smooth(at, TAKEOFF, LANDING);
      const points = Array.from({ length: Math.max(2, Math.ceil(flown * TRAIL_POINTS)) }, (_, i) => {
        const p = route(Math.max(0, Math.min(i / TRAIL_POINTS, flown - 0.09)), size, narrow);
        return `${(size.width / 2 + p.x * unit).toFixed(1)} ${(size.height / 2 - p.y * unit).toFixed(1)}`;
      });
      trail.current?.setAttribute('d', flown > 0.1 && flown < 1 ? `M${points.join('L')}` : '');
    }
    return poses;
  };
  return <SheetScene example invoice={invoice} logo={null} stamp={stamp} frame={frame} onFail={onFail} />;
}
