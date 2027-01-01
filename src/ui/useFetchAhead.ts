import { useEffect } from 'react';
import type { LazyPage } from './lazyPage';

/** For a browser without requestIdleCallback. */
const IDLE_FALLBACK_MS = 1500;

/**
 * Fetches a page's code before it is asked for: when the browser is idle after the first page is shown, and at the
 * latest when a link to it (`links`, a selector) is pointed at, focused or pressed.
 */
export function useFetchAhead(page: LazyPage<unknown>, links: string): void {
  useEffect(() => {
    const fetch = () => void page.fetch();
    const idle = 'requestIdleCallback' in window;
    const timer = idle ? window.requestIdleCallback(fetch) : window.setTimeout(fetch, IDLE_FALLBACK_MS);
    const onIntent = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(links)) fetch();
    };
    const intents = ['pointerover', 'pointerdown', 'focusin'];
    for (const type of intents) document.addEventListener(type, onIntent, { passive: true });
    return () => {
      if (idle) window.cancelIdleCallback(timer);
      else window.clearTimeout(timer);
      for (const type of intents) document.removeEventListener(type, onIntent);
    };
  }, [page, links]);
}
