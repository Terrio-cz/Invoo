let pressed = false;
const waiting: Array<() => void> = [];

function release(): void {
  pressed = false;
  for (const run of waiting.splice(0)) run();
}

// The press comes before the blur it causes, so it is noted for every press; nothing else runs until someone waits.
window.addEventListener(
  'mousedown',
  () => {
    pressed = true;
  },
  true,
);
// A press that turns into a drag or opens a menu ends without a mouseup.
for (const type of ['mouseup', 'dragend', 'pointercancel', 'contextmenu']) {
  window.addEventListener(type, release, true);
}
// Not captured, so only the window's own blur: the button was let go in another window.
window.addEventListener('blur', release);

/**
 * Runs the callback once the mouse button now held is released and returns true; with no button held it returns false
 * and keeps nothing. A field is left on the press, so anything shown right then can move the pressed button from under
 * the pointer and lose the click. A field left by Tab, by the keyboard of a phone or by a script waits for nothing.
 */
export function afterPress(callback: () => void): boolean {
  if (pressed) waiting.push(callback);
  return pressed;
}
