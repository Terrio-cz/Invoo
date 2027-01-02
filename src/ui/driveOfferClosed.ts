import { keepChoice, readKeptChoice } from './keptChoice';

/** Outside the app data, so it is not part of a backup. */
const KEY = 'invoo.drive.offer.v1';
const CLOSED = 'closed';

export function isDriveOfferClosed(storage: Storage): boolean {
  return readKeptChoice(storage, KEY) === CLOSED;
}

export function closeDriveOffer(storage: Storage): void {
  keepChoice(storage, KEY, CLOSED);
}
