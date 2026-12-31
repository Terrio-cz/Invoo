import { useEffect, useRef, type MouseEvent } from 'react';

/**
 * Keeps the keyboard focus on the page when a button disappears with the state it belonged to: `moveFocus` is called
 * once the button used last is gone and nothing else has the focus. Returns the click handler of the buttons' parent.
 */
export function useFocusAfterRemoval(moveFocus: () => void): (event: MouseEvent) => void {
  const used = useRef<Element | null>(null);

  useEffect(() => {
    if (used.current === null || used.current.isConnected) return;
    used.current = null;
    if (document.activeElement === null || document.activeElement === document.body) moveFocus();
  });

  return (event) => {
    used.current = event.target instanceof Element ? event.target.closest('button') : null;
  };
}
