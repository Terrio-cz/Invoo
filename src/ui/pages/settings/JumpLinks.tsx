import { useEffect, useRef, useState } from 'react';

const SECTIONS = [
  ['dodavatel', 'O tobě'],
  ['ucet', 'Účet'],
  ['dph', 'DPH'],
  ['vzhled', 'Vzhled'],
  ['data', 'Záloha'],
  ['ulozene', 'Odběratelé'],
] as const;

// A section counts as the one in view once its top has passed under the header and the row of links.
const UNDER_LINKS_PX = 190;

/** The section under the sticky row of links; the last one once the page is scrolled to its end. */
function useSectionInView(): string {
  const [here, setHere] = useState<string>(SECTIONS[0][0]);
  useEffect(() => {
    const onScroll = () => {
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const passed = SECTIONS.filter(
        ([id]) => (document.getElementById(`sekce-${id}`)?.getBoundingClientRect().top ?? Infinity) < UNDER_LINKS_PX,
      );
      setHere((atEnd ? SECTIONS.at(-1) : passed.at(-1))?.[0] ?? SECTIONS[0][0]);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return here;
}

/** Scrolls to a section and puts the focus on it, so that Tab goes on from there. */
function goTo(id: string): void {
  const section = document.getElementById(`sekce-${id}`);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  section?.focus({ preventScroll: true });
  section?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
}

/** The row of links to the parts of Settings; on a narrow screen it scrolls to keep the current one in sight. */
export function JumpLinks() {
  const here = useSectionInView();
  const row = useRef<HTMLElement>(null);
  useEffect(() => {
    const current = row.current?.querySelector<HTMLElement>('[aria-current]');
    if (!row.current || !current) return;
    // Not scrollIntoView: that would also move the page.
    row.current.scrollLeft = current.offsetLeft - (row.current.clientWidth - current.offsetWidth) / 2;
  }, [here]);

  return (
    <nav className="jump" aria-label="Části nastavení" ref={row}>
      {SECTIONS.map(([id, label]) => (
        <button key={id} type="button" aria-current={here === id ? 'true' : undefined} onClick={() => goTo(id)}>
          {label}
        </button>
      ))}
    </nav>
  );
}
