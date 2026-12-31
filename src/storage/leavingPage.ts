/** What of the window it takes to leave for another address. */
export type LeavingPage = Pick<
  Window,
  'stop' | 'setTimeout' | 'clearTimeout' | 'addEventListener' | 'removeEventListener'
> & { location: Pick<Location, 'assign'> };

// The page lives on until the other one answers, and it must not stay closed.
const LEAVING_MS = 10_000;

/**
 * Sends the browser to `url`. `onStayed`: the page is to be used again, because the other one did not answer in time
 * or the user came back to it. The navigation is stopped before that: a late answer would take away what the user has
 * typed meanwhile.
 */
export function leavePage(page: LeavingPage, url: string, onStayed: () => void): void {
  const stay = () => {
    page.clearTimeout(timer);
    page.removeEventListener('pageshow', onPageShow);
    onStayed();
  };
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) stay();
  };
  const timer = page.setTimeout(() => {
    page.stop();
    stay();
  }, LEAVING_MS);
  page.addEventListener('pageshow', onPageShow);
  page.location.assign(url);
}
