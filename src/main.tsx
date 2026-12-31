import '@fontsource-variable/baloo-2/wght.css';
import '@fontsource-variable/nunito/wght.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './ui/styles/tokens.css';
import './ui/styles/app.css';
import './ui/components/paymentStats.css';
import './ui/components/vatTurnover.css';
import './ui/components/markDate.css';
import { App } from './ui/App';
import './pwa/updatePrompt.css';
import { UpdatePrompt } from './pwa/UpdatePrompt';
import { startServiceWorker } from './pwa/updateStore';
import { takeReturn } from './storage/driveSignIn';
import { browserStorage } from './ui/browserStorage';
import { DriveLeaving } from './ui/components/DriveLeaving';
import { driveOpening } from './ui/driveOpening';

// A browser that did not leave after all, or came back to the page as it was, gets the app.
const LEAVING_MS = 10_000;

const element = document.getElementById('root');
if (element) {
  // Before anything reads the address: a return from Google carries the access in it.
  const returned = takeReturn(window, browserStorage().storage, Date.now());
  // The worker is built only for production; dev and tests never register it.
  const updates = import.meta.env.PROD ? startServiceWorker() : null;
  const root = createRoot(element);
  const open = () =>
    root.render(
      <StrictMode>
        {updates && <UpdatePrompt store={updates} />}
        <App returned={returned} />
      </StrictMode>,
    );
  const opening = returned === null ? driveOpening(() => root.render(<DriveLeaving />)) : null;
  if (opening === null) open();
  else {
    void opening.then((url) => {
      if (url === null) {
        open();
        return;
      }
      window.addEventListener('pageshow', (event) => event.persisted && open(), { once: true });
      setTimeout(open, LEAVING_MS);
      window.location.assign(url);
    });
  }
}
