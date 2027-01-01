/** What of the window it takes to leave for another address. */
export type LeavingPage = Pick<
  Window,
  'stop' | 'setTimeout' | 'clearTimeout' | 'addEventListener' | 'removeEventListener'
> & { location: Pick<Location, 'assign'> };

// The page lives on until the other one answers, and it must not stay closed.
const LEAVING_MS = 10_000;

/**
 * Sends the browser to `url`. `onStayed`: the page is to be used again, because the user came `back` to it or the
 * other one stayed `silent` for `limit` ms. The navigation is stopped before that: a late answer would take away what
 * the user has typed meanwhile.
 */
export function leavePage(
  page: LeavingPage,
  url: string,
  onStayed: (why: 'back' | 'silent') => void,
  limit = LEAVING_MS,
): void {
  const stay = (why: 'back' | 'silent') => {
    page.clearTimeout(timer);
    page.removeEventListener('pageshow', onPageShow);
    onStayed(why);
  };
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) stay('back');
  };
  const timer = page.setTimeout(() => {
    page.stop();
    stay('silent');
  }, limit);
  page.addEventListener('pageshow', onPageShow);
  page.location.assign(url);
}
