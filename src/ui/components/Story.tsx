import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatCzechDate } from '../../domain/dates';
import type { Invoice } from '../../domain/invoice';
import { useCalmMotion } from '../useCalmMotion';
import { useLazyModule } from '../useLazyModule';
import { Clouds } from './Clouds';
import { Eyes } from './Eyes';
import { InvoicePaper } from './InvoicePaper';

const CHAPTERS = [
  {
    title: 'Zbytek doplní Invoo',
    text: 'Číslo, splatnost, součty i QR platbu. Zákazník ji naskenuje v bance a zaplatí.',
  },
  {
    title: 'Pošleš ji',
    text: 'Stáhni PDF a pošli ho, jak ti to vyhovuje. Od té chvíle je faktura na cestě.',
  },
  {
    title: 'Invoo hlídá termín',
    text: 'V přehledu vidíš, kolik peněz letí k tobě a kdy mají přistát. Když se některé zpozdí, řekne ti to a připraví zdvořilou připomínku.',
  },
  {
    title: 'Zaplaceno',
    text: 'Jedno kliknutí a máš klid. Invoo hlídá dál.',
  },
];
const LAST = CHAPTERS.length;

const loadScene = () => import('../sheet/StoryScene');

/** The place on the story, 0 at the opening and the number of a chapter while it is in the middle of the window. */
function placeOf(story: HTMLElement): number {
  const chapters = [...story.querySelectorAll<HTMLElement>('.story__chapter')];
  const middle = window.scrollY + window.innerHeight / 2;
  const centres = chapters.map((c) => c.offsetTop + story.offsetTop + c.offsetHeight / 2);
  centres[0] = window.innerHeight / 2;
  const next = centres.findIndex((centre) => centre >= middle);
  if (next === -1) return LAST;
  if (next === 0) return 0;
  const [a = 0, b = 1] = [centres[next - 1], centres[next]];
  return Math.min(LAST, Math.max(0, next - 1 + (middle - a) / (b - a)));
}

interface StoryProps {
  invoice: Invoice;
  opening: ReactNode;
}

/**
 * One invoice from the sentence to the money: the sheet is written, folded into a plane, crosses the sky and opens
 * again as paid. The scroll drives it. The scene is a picture only, the chapters say everything in words; where it
 * cannot be drawn, or motion is not welcome, the flat invoice lies there instead.
 */
export function Story({ invoice, opening }: StoryProps) {
  const root = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const trail = useRef<SVGPathElement>(null);
  const place = useRef(0);
  const calm = useCalmMotion();
  const { module, failed } = useLazyModule(calm ? null : loadScene);
  const [undrawable, setUndrawable] = useState(false);
  const flat = calm || failed || undrawable;
  const stamp = `Zaplaceno ${formatCzechDate(invoice.dueDate).replace(/ \d{4}$/, '')}`;

  useEffect(() => {
    const measure = () => {
      if (root.current) place.current = placeOf(root.current);
    };
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, []);

  return (
    <div className={`story${flat ? ' story--flat' : ''}`} ref={root}>
      <div className="story__sticky">
        <div className="story__scene" ref={scene} aria-hidden="true">
          <div className="story__evening" />
          <svg className="story__trail">
            <path ref={trail} />
          </svg>
          {flat ? (
            <div className="story__flat">
              <InvoicePaper invoice={{ ...invoice, showQr: false }} logo={null} />
            </div>
          ) : module ? (
            <module.StoryScene
              invoice={invoice}
              stamp={stamp}
              place={place}
              box={scene}
              trail={trail}
              onFail={() => setUndrawable(true)}
            />
          ) : null}
          <Clouds>
            <div className="story__eyes">
              <Eyes size={150} mood="scene" blink />
            </div>
          </Clouds>
        </div>
      </div>
      <section className="story__chapter story__chapter--opening">
        <div className="container">{opening}</div>
      </section>
      {CHAPTERS.map((chapter) => (
        <section className="story__chapter" key={chapter.title}>
          <div className="container">
            <div className="story__text">
              <h2>{chapter.title}</h2>
              <p>{chapter.text}</p>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}
