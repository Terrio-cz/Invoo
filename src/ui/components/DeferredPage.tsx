import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { isStoring } from '../isStoring';
import type { LazyPage } from '../lazyPage';
import { useStore } from '../StoreProvider';
import { useDocumentTitle } from '../useDocumentTitle';
import { useTone } from '../useTone';

const QUIET_MS = 300;

interface DeferredPageProps<T> {
  page: LazyPage<T>;
  /** The page's name, its heading and title while its code is not here. */
  title: string;
  children: (module: T) => ReactNode;
}

/** A page once its code has arrived; until then its heading, and what to do when the code cannot be had. */
export function DeferredPage<T>({ page, title, children }: DeferredPageProps<T>) {
  const { module, failed } = useSyncExternalStore(page.subscribe, page.getState, page.getState);
  // The way to a page asks for its code; this is for the page the app was opened on. A failure is not asked for twice.
  useEffect(() => {
    if (!page.getState().failed) void page.fetch();
  }, [page]);
  return module === null ? <PageWait title={title} failed={failed} retry={page.fetch} /> : children(module);
}

function PageWait({ title, failed, retry }: { title: string; failed: boolean; retry: () => unknown }) {
  // Loading the app anew costs nothing only while the data is in the browser.
  const stored = isStoring(useStore());
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setLate(true), QUIET_MS);
    return () => window.clearTimeout(timer);
  }, []);
  useDocumentTitle(title);
  useTone('calm');
  // The focus put on this heading goes on to the heading of the page that replaces it.
  const heading = useCallback((element: HTMLHeadingElement) => {
    return () => {
      if (document.activeElement !== element) return;
      queueMicrotask(() => {
        const next = document.querySelector<HTMLElement>('main h1');
        if (!next) return;
        next.tabIndex = -1;
        next.focus({ preventScroll: true });
      });
    };
  }, []);

  return (
    <div className="page container page-wait">
      <h1 ref={heading} tabIndex={-1}>
        {title}
      </h1>
      {failed ? (
        <>
          <p role="alert">
            Stránku se nepodařilo načíst.{' '}
            {stored
              ? 'Načti stránku znovu, o nic nepřijdeš.'
              : 'Zkus to znovu. Kdyby se načetla znovu celá aplikace, o to, co se neukládá, přijdeš.'}
          </p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => (stored ? window.location.reload() : void retry())}
          >
            {stored ? 'Načíst znovu' : 'Zkusit znovu'}
          </button>
        </>
      ) : (
        <p role="status">{late ? 'Otevírám…' : ''}</p>
      )}
    </div>
  );
}
