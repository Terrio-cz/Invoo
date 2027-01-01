import { useEffect, useRef } from 'react';
import type { Invoice } from '../../domain/invoice';
import { drawInvoice, printFonts } from './invoicePrint';
import { sheetRenderer, VIEW_HEIGHT, type SheetPose, type SheetRenderer } from './sheetRenderer';

export interface SceneSize {
  /** Pixels of the canvas box. */
  width: number;
  height: number;
  /** Half of the visible width in world units; half of the height is VIEW_HEIGHT / 2. */
  half: number;
}

interface SheetSceneProps {
  invoice: Invoice;
  /** The data URL of the invoice's logo, null for none. */
  logo: string | null;
  /** The second picture, with a stamp over it. */
  stamp?: string | undefined;
  example?: boolean;
  /** The sheets at this moment (seconds since the start). */
  frame: (seconds: number, size: SceneSize) => readonly SheetPose[];
  /** The browser draws no 3D, or stopped drawing it: the page shows its flat picture instead. */
  onFail: () => void;
}

const MAX_DENSITY = 2;

/** A logo that does not decode is left off the sheet. */
async function decoded(source: string | null): Promise<HTMLImageElement | null> {
  if (!source) return null;
  const image = new Image();
  image.src = source;
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}

/** A transparent canvas with sheets of paper. It draws only while it is on the screen of a visible tab. */
export function SheetScene({ invoice, logo, stamp, example = false, frame, onFail }: SheetSceneProps) {
  const host = useRef<HTMLSpanElement>(null);
  const renderer = useRef<SheetRenderer | null>(null);
  const latest = useRef({ frame, onFail });
  useEffect(() => {
    latest.current = { frame, onFail };
  });

  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    // A canvas of its own for every start: one whose context was given back cannot be used again.
    const element = document.createElement('canvas');
    element.className = 'sheet-scene';
    parent.append(element);
    const made = sheetRenderer(element, () => latest.current.onFail());
    if (!made) {
      element.remove();
      latest.current.onFail();
      return;
    }
    renderer.current = made;
    const started = performance.now();
    let request = 0;
    let onScreen = true;
    const draw = () => {
      const { clientWidth: width, clientHeight: height } = element;
      if (width === 0 || height === 0) return;
      const density = Math.min(window.devicePixelRatio || 1, MAX_DENSITY);
      const [w, h] = [Math.round(width * density), Math.round(height * density)];
      if (element.width !== w || element.height !== h) Object.assign(element, { width: w, height: h });
      const seconds = (performance.now() - started) / 1000;
      made.draw(latest.current.frame(seconds, { width, height, half: (VIEW_HEIGHT / 2) * (width / height) }));
    };
    const loop = () => {
      draw();
      request = requestAnimationFrame(loop);
    };
    const wake = () => {
      cancelAnimationFrame(request);
      request = onScreen && !document.hidden ? requestAnimationFrame(loop) : 0;
    };
    const watcher = new IntersectionObserver(([entry]) => {
      onScreen = entry?.isIntersecting ?? true;
      wake();
    });
    watcher.observe(element);
    document.addEventListener('visibilitychange', wake);
    wake();
    return () => {
      cancelAnimationFrame(request);
      watcher.disconnect();
      document.removeEventListener('visibilitychange', wake);
      renderer.current = null;
      made.dispose();
      element.remove();
    };
  }, []);

  useEffect(() => {
    let current = true;
    // Without the fonts the picture is still drawn, in the browser's own.
    void Promise.all([printFonts().catch(() => []), decoded(logo)]).then(([, image]) => {
      if (!current || !renderer.current) return;
      try {
        const picture = document.createElement('canvas');
        drawInvoice(picture, invoice, { example, logo: image });
        renderer.current.print(picture, 0);
        if (stamp) {
          drawInvoice(picture, invoice, { stamp, example, logo: image });
          renderer.current.print(picture, 1);
        }
      } catch {
        latest.current.onFail();
      }
    });
    return () => {
      current = false;
    };
  }, [invoice, logo, stamp, example]);

  return <span ref={host} className="sheet-host" aria-hidden="true" />;
}
