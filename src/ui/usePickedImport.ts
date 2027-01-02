import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { useLoadHold } from './linkedFileContext';
import { useFocusAfterRemoval } from './useFocusAfterRemoval';
import { useLoadAdvice } from './useLoadAdvice';

export interface PickedImport<T> {
  /** What was read from the picked file; null while there is nothing to preview. */
  picked: T | null;
  reading: boolean;
  error: string | null;
  /** The file input gets the focus back when the preview closes. */
  input: RefObject<HTMLInputElement | null>;
  pick: (file: File | undefined) => Promise<void>;
  close: () => void;
  /** The click handler of the element around the input and the preview. */
  onClick: (event: MouseEvent) => void;
}

/**
 * Picking a file to import: `load` fetches the code with the first file, `read` makes of the file what the preview
 * shows, or rejects with a Czech sentence.
 */
export function usePickedImport<M, T>(
  load: () => Promise<M>,
  read: (module: M, file: File) => Promise<T>,
): PickedImport<T> {
  const advice = useLoadAdvice();
  const [picked, setPicked] = useState<T | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // A newer pick, and leaving the page, make the result of an older read worthless.
  const lastRead = useRef(0);
  useEffect(
    () => () => {
      lastRead.current += 1;
    },
    [],
  );
  // What the preview promises was worked out from the data as it is now, and it is gone when the page opens anew.
  useLoadHold(picked !== null || reading);
  const onClick = useFocusAfterRemoval(() => input.current?.focus({ preventScroll: true }));

  const pick = async (file: File | undefined) => {
    if (!file) return;
    lastRead.current += 1;
    const current = lastRead.current;
    setError(null);
    setReading(true);
    const fail = (message: string) => {
      setError(message);
      // The same file can be picked again after it was fixed.
      if (input.current) input.current.value = '';
    };
    try {
      const module = await load().catch(() => null);
      if (current !== lastRead.current) return;
      if (module === null) {
        fail(`Import se nepodařilo načíst. ${advice}`);
        return;
      }
      const result = await read(module, file);
      if (current === lastRead.current) setPicked(result);
    } catch (reason) {
      if (current !== lastRead.current) return;
      fail(reason instanceof Error ? reason.message : 'Soubor se nepodařilo přečíst. Vyber ho prosím znovu.');
    } finally {
      if (current === lastRead.current) setReading(false);
    }
  };

  const close = () => {
    setPicked(null);
    setError(null);
  };

  return { picked, reading, error, input, pick, close, onClick };
}
