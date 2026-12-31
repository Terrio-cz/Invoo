import { createContext, useContext } from 'react';
import type { UpdateStore } from './updateStore';

/** Null where the app has no service worker, so that every reload brings the newest version. */
export const UpdatesContext = createContext<UpdateStore | null>(null);

/** Opens the newest version of the app; false when this one is the newest the browser can get now. */
export function useNewestVersion(): () => Promise<boolean> {
  const updates = useContext(UpdatesContext);
  return async () => {
    if (updates) return updates.openNewest();
    window.location.reload();
    return true;
  };
}
