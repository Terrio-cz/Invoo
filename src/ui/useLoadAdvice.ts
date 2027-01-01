import { isStoring } from './isStoring';
import { useStore } from './StoreProvider';

/** What to do about a part of the app that did not load. A reload loses what the browser does not store. */
export function useLoadAdvice(): string {
  return isStoring(useStore())
    ? 'Obnov stránku a zkus to znovu.'
    : 'Zkus to znovu. Stránku neobnovuj, co se neukládá, by se ztratilo.';
}
