import { useEffect, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { fetchAresCompany } from '../czech/aresClient';
import type { Party } from '../domain/invoice';
import { createAresLookup, type AresLookupState, type AresLookupStore } from './aresLookup';

interface AresLookup extends Pick<AresLookupStore, 'start' | 'reset'> {
  state: AresLookupState;
  /** For the IČO input: Enter starts the lookup of what is typed in it. */
  startOnEnter: (event: KeyboardEvent<HTMLInputElement>, onFound: (party: Party) => void) => void;
}

/** One ARES lookup of a form; leaving the page drops it. */
export function useAresLookup(): AresLookup {
  const [store] = useState(() => createAresLookup((ico, signal) => fetchAresCompany(ico, signal)));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => store.reset, [store]);

  return {
    state,
    start: store.start,
    reset: store.reset,
    startOnEnter(event, onFound) {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
      event.preventDefault();
      // A held key repeats and would send another request as soon as the first one is answered.
      if (!event.repeat) store.start(event.currentTarget.value, onFound);
    },
  };
}
