import { useEffect, useState } from 'react';

export interface LazyModule<T> {
  module: T | null;
  /** The part of the app did not load: offline before the first visit ended, or replaced by a newer version. */
  failed: boolean;
}

/** A part of the app loaded when it is first needed. `load` is a function of a module, or null while not needed. */
export function useLazyModule<T>(load: (() => Promise<T>) | null): LazyModule<T> {
  const [state, setState] = useState<LazyModule<T>>({ module: null, failed: false });
  useEffect(() => {
    if (!load) return;
    let current = true;
    load().then(
      (module) => current && setState({ module, failed: false }),
      () => current && setState({ module: null, failed: true }),
    );
    return () => {
      current = false;
    };
  }, [load]);
  return state;
}
