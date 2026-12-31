import type { DriveFile } from '../storage/driveFile';
import { indexedDbRecords } from '../storage/linkedFileRecords';
import type { LinkTarget } from '../storage/linkTarget';
import { syncMarker } from '../storage/syncMarker';
import { browserStorage } from './browserStorage';
import { driveServices } from './driveServices';

// Longer than the check of Google takes; whatever happens, the app opens.
const OPENING_MS = 4_000;

async function linkedDrive(): Promise<DriveFile | null> {
  const record = await indexedDbRecords<LinkTarget>(() => window.indexedDB).readLink();
  return record?.handle.kind === 'drive' ? record.handle : null;
}

/** Null when the app can open right away; else where to leave for first, or null when to stay after all. */
export function driveOpening(onWaiting: () => void): Promise<string | null> | null {
  const { offered, automatic, disconnecting } = driveServices();
  // Without the marker nothing is linked, or the first agreement is still to come: the app takes care of that,
  // and of a link the user has given up.
  if (!offered || disconnecting.is() || syncMarker(browserStorage().storage).read() === null) return null;
  if (automatic.step(true) !== 'redirect') return null;
  let late = false;
  const limit = new Promise<null>((resolve) => {
    setTimeout(() => {
      late = true;
      resolve(null);
    }, OPENING_MS);
  });
  const renew = async () => {
    const linked = await linkedDrive().catch(() => null);
    if (!linked) return null;
    onWaiting();
    return automatic.attempt(() => !late, { returnTo: window.location.hash, email: linked.email });
  };
  return Promise.race([renew(), limit]);
}
