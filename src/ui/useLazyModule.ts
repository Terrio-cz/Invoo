import { useCallback, useEffect, useState } from 'react';

export interface LazyModule<T> {
  module: T | null;
  /** The part of the app did not load: offline before the first visit ended, or replaced by a newer version. */
  failed: boolean;
  /** A retry of the failed part is on its way. */
  retrying: boolean;
  retry: () => void;
}

/** A part of the app loaded when it is first needed. `load` is a function of a module, or null while not needed. */
export function useLazyModule<T>(load: (() => Promise<T>) | null): LazyModule<T> {
  const [state, setState] = useState({ module: null as T | null, failed: false, retrying: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!load) return;
    let current = true;
    load().then(
      (module) => current && setState({ module, failed: false, retrying: false }),
      () => current && setState({ module: null, failed: true, retrying: false }),
    );
    return () => {
      current = false;
    };
  }, [load, attempt]);
  const retry = useCallback(() => {
    setState((before) => ({ ...before, retrying: true }));
    setAttempt((before) => before + 1);
  }, []);
  return { ...state, retry };
}
