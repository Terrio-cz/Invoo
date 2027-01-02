import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { formatCzechDate } from '../../domain/dates';
import type { Invoice } from '../../domain/invoice';
import { invoiceTotals } from '../../domain/invoiceTotals';
import { formatCzk } from '../../domain/money';
import { canDraw3d } from '../canDraw3d';
import { EXAMPLE_QR } from '../exampleQr';
import { dayText } from '../sayText';
import { useCalmMotion } from '../useCalmMotion';
import { useLazyModule } from '../useLazyModule';
import { Clouds } from './Clouds';
import { Eyes } from './Eyes';
import { InvoicePaper } from './InvoicePaper';
import { StoryPicture, type StoryStep } from './StoryPicture';

const CHAPTERS: { step: StoryStep; title: string; text: string }[] = [
  {
    step: 'filled',
    title: 'Zbytek doplní Invoo',
    text: 'Číslo, splatnost, součty i QR platbu. Zákazník ji naskenuje v bance a zaplatí.',
  },
  {
    step: 'sent',
    title: 'Pošleš ji',
    text: 'Stáhni PDF a pošli ho, jak ti to vyhovuje. Od té chvíle je faktura na cestě.',
  },
  {
    step: 'watched',
    title: 'Invoo hlídá termín',
    text: 'V přehledu vidíš, kolik peněz letí k tobě a kdy mají přistát. Když se některé zpozdí, řekne ti to a připraví zdvořilou připomínku.',
  },
  {
    step: 'paid',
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
 * again as paid. The scroll drives it. The scene is a picture only, the chapters say everything in words. Where it
 * cannot be drawn, or motion is not welcome, there is no stage: the flat invoice and four short steps with a picture.
 */
export function Story({ invoice, opening }: StoryProps) {
  const root = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const trail = useRef<SVGPathElement>(null);
  const place = useRef(0);
  const floor = useRef(0);
  const calm = useCalmMotion();
  const still = calm || !canDraw3d();
  const { module, failed } = useLazyModule(still ? null : loadScene);
  const [undrawable, setUndrawable] = useState(false);
  const flat = still || failed || undrawable;
  /** Whether the window shows the story, not what follows it. */
  const reading = useRef(false);
  const wasFlat = useRef(flat);
  const stamp = `Zaplaceno ${formatCzechDate(invoice.dueDate).replace(/ \d{4}$/, '')}`;

  const measure = useCallback(() => {
    if (!root.current) return;
    place.current = placeOf(root.current);
    const story = root.current.getBoundingClientRect();
    reading.current = story.bottom > window.innerHeight / 2;
    const words = root.current.querySelector('.hero');
    if (words) floor.current = words.getBoundingClientRect().bottom - story.top;
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    // The words grow without a scroll or a resize: a font arrives, the line about Google Drive or a question appears.
    const grown = new ResizeObserver(measure);
    const words = root.current?.querySelector('.hero');
    if (words) grown.observe(words);
    return () => {
      grown.disconnect();
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  // The drawing can fail while somebody is far down the tall story: the short one keeps them at the same chapter.
  useLayoutEffect(() => {
    if (flat === wasFlat.current) return;
    wasFlat.current = flat;
    const chapter = Math.round(place.current);
    if (!flat || !reading.current || chapter === 0) return;
    root.current
      ?.querySelectorAll('.story__chapter')
      [chapter]?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [flat]);

  return (
    <div className={`story${flat ? ' story--flat' : ''}`} ref={root}>
      {flat ? null : (
        <div className="story__sticky">
          <div className="story__scene" ref={scene} aria-hidden="true">
            <div className="story__evening" />
            <svg className="story__trail">
              <path ref={trail} />
            </svg>
            {module ? (
              <module.StoryScene
                invoice={invoice}
                stamp={stamp}
                place={place}
                box={scene}
                trail={trail}
                floor={floor}
                onFail={() => {
                  // The loss can come before the page hears of the last scroll.
                  measure();
                  setUndrawable(true);
                }}
              />
            ) : null}
            <Clouds>
              <div className="story__eyes">
                <Eyes size={150} mood="scene" blink />
              </div>
            </Clouds>
          </div>
        </div>
      )}
      <section className="story__chapter story__chapter--opening">
        <div className="container">
          {opening}
          {flat ? (
            <div className="story__flat" aria-hidden="true">
              <InvoicePaper invoice={invoice} logo={null} qrText={EXAMPLE_QR} />
            </div>
          ) : null}
        </div>
      </section>
      {CHAPTERS.map((chapter) => (
        <section className="story__chapter" key={chapter.title}>
          <div className="container">
            <div className="story__text">
              {flat ? (
                <StoryPicture
                  step={chapter.step}
                  number={invoice.number}
                  due={dayText(invoice.dueDate)}
                  amount={formatCzk(invoiceTotals(invoice).totalCents)}
                  stamp={stamp}
                />
              ) : null}
              <h2>{chapter.title}</h2>
              <p>{chapter.text}</p>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}
