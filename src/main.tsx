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
import { leavePage } from './storage/leavingPage';
import { browserStorage } from './ui/browserStorage';
import { DriveLeaving } from './ui/components/DriveLeaving';
import { driveOpening } from './ui/driveOpening';
import { driveServices } from './ui/driveServices';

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
        <App returned={returned} updates={updates} />
      </StrictMode>,
    );
  const opening = returned === null ? driveOpening(() => root.render(<DriveLeaving connecting={false} />)) : null;
  if (opening === null) open();
  else {
    void opening.then((url) => {
      if (url === null) {
        open();
        return;
      }
      leavePage(window, url, () => {
        driveServices().automatic.gaveUp(url);
        open();
      });
    });
  }
}
