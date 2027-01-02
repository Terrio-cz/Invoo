import { useEffect } from 'react';
import { DeferredPage } from './components/DeferredPage';
import { Shell } from './components/Shell';
import { ToastProvider } from './components/Toast';
import { UpdatesContext } from '../pwa/updates';
import type { UpdateStore } from '../pwa/updateStore';
import type { SignInReturn } from '../storage/driveSignIn';
import { LinkedFileProvider } from './LinkedFileProvider';
import { InvoiceList } from './pages/InvoiceList';
import { LazyPage } from './lazyPage';
import { Landing } from './pages/Landing';
import { preparePages, startRoute, toHash, useHashRoute, type Route } from './router';
import { StoreProvider, useStore } from './StoreProvider';
import { useFetchAhead } from './useFetchAhead';

// Opened by a click, so not in the first load. The way back from Google, the notices and the stored data stay in it.
const settings = new LazyPage(() => import('./pages/Settings'));
const detail = new LazyPage(() => import('./pages/DocumentDetail'));
const editor = new LazyPage(() => import('./pages/InvoiceEditor'));
const creditNote = new LazyPage(() => import('./pages/CreditNote'));
const reports = new LazyPage(() => import('./pages/Reports'));
preparePages((route) => {
  if (route?.name === 'nastaveni') return settings.fetch();
  if (route?.name === 'faktura') return detail.fetch();
  if (route?.name === 'prehledy') return reports.fetch();
  if (route?.name === 'nova' || route?.name === 'upravit') return editor.fetch();
  return route?.name === 'dobropis' ? creditNote.fetch() : null;
});

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case 'uvod':
      return <Landing />;
    case 'faktury':
      return <InvoiceList />;
    case 'prehledy':
      return (
        <DeferredPage page={reports} title="Přehledy a daně">
          {({ Reports }) => <Reports />}
        </DeferredPage>
      );
    case 'nova':
      return (
        <DeferredPage page={editor} title="Nová faktura">
          {({ InvoiceEditor }) => <InvoiceEditor key="nova" />}
        </DeferredPage>
      );
    case 'upravit':
      return (
        <DeferredPage page={editor} title="Úprava faktury">
          {({ InvoiceEditor }) => <InvoiceEditor key={route.id} editId={route.id} />}
        </DeferredPage>
      );
    case 'dobropis':
      return (
        <DeferredPage page={creditNote} title="Dobropis">
          {({ CreditNote }) => <CreditNote key={route.id} id={route.id} />}
        </DeferredPage>
      );
    case 'faktura':
      return (
        <DeferredPage page={detail} title="Faktura">
          {({ DocumentDetail }) => <DocumentDetail key={route.id} id={route.id} />}
        </DeferredPage>
      );
    case 'nastaveni':
      return (
        <DeferredPage page={settings} title="Nastavení">
          {({ Settings }) => <Settings />}
        </DeferredPage>
      );
  }
}

function Routed() {
  const { data } = useStore();
  const route = useHashRoute() ?? startRoute(data);
  const routeKey = 'id' in route ? `${route.name}-${route.id}` : route.name;
  useFetchAhead(settings, `a[href="${toHash({ name: 'nastaveni' })}"]`);
  useFetchAhead(detail, 'a[href^="#faktura-"]');
  useFetchAhead(editor, 'a[href="#nova-faktura"], a[href^="#upravit-"]');
  useFetchAhead(creditNote, 'a[href^="#dobropis-"]');
  useFetchAhead(reports, `a[href="${toHash({ name: 'prehledy' })}"]`);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [routeKey]);

  return (
    <Shell route={route}>
      <Page route={route} />
    </Shell>
  );
}

interface AppProps {
  updates: UpdateStore | null;
  /** What Google sent the browser back with, when that is how the page was opened. */
  returned: SignInReturn | null;
}

export function App({ returned, updates }: AppProps) {
  return (
    <UpdatesContext value={updates}>
      <ToastProvider>
        <StoreProvider>
          <LinkedFileProvider returned={returned}>
            <Routed />
          </LinkedFileProvider>
        </StoreProvider>
      </ToastProvider>
    </UpdatesContext>
  );
}
