/** Outside the app data, so it is not part of a backup. */
const KEY = 'invoo.drive.offer.v1';
const CLOSED = 'closed';

export function isDriveOfferClosed(storage: Storage): boolean {
  return storage.getItem(KEY) === CLOSED;
}

export function closeDriveOffer(storage: Storage): void {
  try {
    storage.setItem(KEY, CLOSED);
  } catch {
    // A full storage must not break the button: the offer then stays closed for the visit, in component state.
  }
}
