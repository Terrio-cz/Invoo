import { useEffect, useState, useSyncExternalStore } from 'react';
import { fetchAresCompany } from '../czech/aresClient';
import { createAresLookup, type AresLookupState, type AresLookupStore } from './aresLookup';

interface AresLookup extends Pick<AresLookupStore, 'start' | 'reset'> {
  state: AresLookupState;
}

/** One ARES lookup of a form; leaving the page drops it. */
export function useAresLookup(): AresLookup {
  const [store] = useState(() => createAresLookup((ico, signal) => fetchAresCompany(ico, signal)));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => store.reset, [store]);
  return { state, start: store.start, reset: store.reset };
}
