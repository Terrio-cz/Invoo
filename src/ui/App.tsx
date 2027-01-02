import { useEffect } from 'react';
import { DeferredPage } from './components/DeferredPage';
import { Shell } from './components/Shell';
import { ToastProvider } from './components/Toast';
import { UpdatesContext } from '../pwa/updates';
import type { UpdateStore } from '../pwa/updateStore';
import type { SignInReturn } from '../storage/driveSignIn';
import { LinkedFileProvider } from './LinkedFileProvider';
import { InvoiceEditor } from './pages/InvoiceEditor';
import { InvoiceList } from './pages/InvoiceList';
import { LazyPage } from './lazyPage';
import { Landing } from './pages/Landing';
import { preparePages, startRoute, toHash, useHashRoute, type Route } from './router';
import { StoreProvider, useStore } from './StoreProvider';
import { useFetchAhead } from './useFetchAhead';

// Opened by a click, so not in the first load. The way back from Google, the notices and the stored data stay in it.
const settings = new LazyPage(() => import('./pages/Settings'));
const detail = new LazyPage(() => import('./pages/InvoiceDetail'));
preparePages((route) => {
  if (route?.name === 'nastaveni') return settings.fetch();
  return route?.name === 'faktura' ? detail.fetch() : null;
});

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case 'uvod':
      return <Landing />;
    case 'faktury':
      return <InvoiceList />;
    case 'nova':
      return <InvoiceEditor key="nova" />;
    case 'upravit':
      return <InvoiceEditor key={route.id} editId={route.id} />;
    case 'faktura':
      return (
        <DeferredPage page={detail} title="Faktura">
          {({ InvoiceDetail }) => <InvoiceDetail key={route.id} id={route.id} />}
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
