import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';

/**
 * Oči jsou značka Invoo: „oo“ v logu, které hlídá splatnost.
 * - watch  = dívají se nahoru doprava (výchozí)
 * - read   = čtou fakturu (dolů)
 * - follow = sledují kurzor
 * - happy  = zaplaceno (přivřené, usměvavé)
 * - scene  = dívají se tam, kam řekne rodič přes --look-x a --look-y (-1 až 1)
 */
export type EyesMood = 'watch' | 'read' | 'follow' | 'scene' | 'happy' | 'shut';

interface EyesProps {
  size?: number;
  mood?: EyesMood;
  /** solid = bílé oči na barevném podkladu, outline = s obrysem na světlém podkladu */
  variant?: 'solid' | 'outline';
  className?: string;
  /** The big eyes blink now and then; the ones in the logo never do. */
  blink?: boolean;
}

const FIXED: Record<'watch' | 'read', [number, number]> = {
  watch: [0.75, -0.45],
  read: [0, 0.9],
};

export function Eyes({ size = 24, mood = 'watch', variant = 'solid', className = '', blink = false }: EyesProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [direction, setDirection] = useState<[number, number]>(FIXED.watch);

  useEffect(() => {
    if (mood !== 'follow') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0;
    const onMove = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const element = ref.current;
        if (!element) return;
        const rect = element.getBoundingClientRect();
        const dx = event.clientX - (rect.left + rect.width / 2);
        const dy = event.clientY - (rect.top + rect.height / 2);
        const distance = Math.hypot(dx, dy) || 1;
        const reach = Math.min(1, distance / 140);
        setDirection([(dx / distance) * reach, (dy / distance) * reach]);
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
    };
  }, [mood]);

  const style = { '--eye': `${size}px` } as CSSProperties;
  const classes = `eyes eyes--${variant}${blink ? ' eyes--blink' : ''} ${className}`.trim();

  if (mood === 'happy' || mood === 'shut') {
    return (
      <span className={classes} style={style} aria-hidden="true">
        {[0, 1].map((index) => (
          <svg key={index} className="eye-happy" viewBox="0 0 40 40">
            <path d={mood === 'happy' ? 'M6 27 Q20 7 34 27' : 'M5 17 Q20 33 35 17'} />
          </svg>
        ))}
      </span>
    );
  }

  const [x, y] = mood === 'follow' ? direction : mood === 'scene' ? [0, 0] : FIXED[mood];
  // The outlined eyes are the ones in the logo and on the printed invoice: whole tenths of a pixel, as they always were.
  // The big ones move by a share of the eye, because CSS draws them smaller than `size` on a phone.
  const step = (value: number) =>
    variant === 'outline' ? `${(value * size * 0.17).toFixed(1)}px` : `calc(var(--eye) * ${(value * 0.22).toFixed(3)})`;
  const pupil = {
    transform:
      mood === 'scene'
        ? 'translate(calc(var(--eye) * 0.22 * var(--look-x, 0)), calc(var(--eye) * 0.22 * var(--look-y, 0)))'
        : `translate(${step(x)}, ${step(y)})`,
  };

  return (
    <span ref={ref} className={classes} style={style} aria-hidden="true">
      <span className="eye">
        <span className="pupil" style={pupil} />
      </span>
      <span className="eye">
        <span className="pupil" style={pupil} />
      </span>
    </span>
  );
}
