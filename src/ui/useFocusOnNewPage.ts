import { useEffect, useRef, type RefObject } from 'react';

/**
 * What had the focus leaves with the old page, so the keyboard and a screen reader go on from the heading of the new
 * one, unless that page has put the focus somewhere itself. The first page of the app is left as the browser loaded it.
 */
export function useFocusOnNewPage(main: RefObject<HTMLElement | null>, page: string): void {
  const shown = useRef(page);
  useEffect(() => {
    if (shown.current === page) return;
    shown.current = page;
    if (main.current?.contains(document.activeElement)) return;
    const heading = main.current?.querySelector('h1');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [main, page]);
}
