import { useRef, type RefObject } from 'react';
import type { Invoice } from '../../domain/invoice';
import { follow, type Follow } from './follow';
import { smooth } from './pose';
import { SheetScene, type SceneSize } from './SheetScene';
import { VIEW_HEIGHT } from './sheetRenderer';
import { storySheets, upright } from './storyPose';
import { trailPoints } from './trail';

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
  const glide = useRef<{ seconds: number; at?: Follow; floor?: Follow }>({ seconds: 0 });
  // The scene reads it through a ref, so it needs no memo.
  const frame = (seconds: number, size: SceneSize) => {
    const last = glide.current;
    const dt = seconds - last.seconds;
    // Everything follows the one place, so the sheet, the eyes, the evening and the trail stay together.
    const next = { seconds, at: follow(last.at, place.current, dt), floor: follow(last.floor, floor.current, dt) };
    glide.current = next;
    const at = next.at.shown;
    // Room for the gap under the words and for the sheet's breathing.
    const ceiling = (size.height / 2 - next.floor.shown - 16) / (size.height / VIEW_HEIGHT);
    const alpha = smooth(seconds, 0, 0.35);
    const poses = storySheets(at, seconds, size, ceiling).map((sheet) => ({
      ...sheet,
      alpha: (sheet.alpha ?? 1) * alpha,
    }));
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
      style.setProperty('--trail', (smooth(at, 2.3, 2.6) - smooth(at, 3.35, 3.7)).toFixed(3));
      const points = trailPoints(at, pose.scale, size, ceiling).map(
        (p) => `${(size.width / 2 + p.x * unit).toFixed(1)} ${(size.height / 2 - p.y * unit).toFixed(1)}`,
      );
      trail.current?.setAttribute('d', points.length > 1 ? `M${points.join('L')}` : '');
    }
    return poses;
  };
  return <SheetScene example invoice={invoice} logo={null} stamp={stamp} frame={frame} onFail={onFail} />;
}
