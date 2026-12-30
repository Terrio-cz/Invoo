interface EnterEvent {
  key: string;
  repeat: boolean;
  nativeEvent: { isComposing: boolean };
  preventDefault: () => void;
}

/**
 * Runs `action` once per press of Enter. A held key repeats, and on a button the browser turns every repeat into a
 * click, so the default is always prevented.
 */
export function onEnter(event: EnterEvent, action: () => void): void {
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
  event.preventDefault();
  if (!event.repeat) action();
}
