import { createContext, useContext } from 'react';
import type { NewestVersion, UpdateStore } from './updateStore';

/** Null where the app has no service worker, so that every reload brings the newest version. */
export const UpdatesContext = createContext<UpdateStore | null>(null);

/** Opens the newest version of the app, see UpdateStore.openNewest; without a worker a reload brings it. */
export function openNewestVersion(
  updates: UpdateStore | null,
  mayOpen: () => boolean,
  reload: () => void,
): Promise<NewestVersion> {
  if (updates) return updates.openNewest(mayOpen);
  if (!mayOpen()) return Promise.resolve('held');
  reload();
  return Promise.resolve('opened');
}

export function useNewestVersion(): (mayOpen: () => boolean) => Promise<NewestVersion> {
  const updates = useContext(UpdatesContext);
  return (mayOpen) => openNewestVersion(updates, mayOpen, () => window.location.reload());
}
