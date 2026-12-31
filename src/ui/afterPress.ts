/**
 * Runs the callback once, when the mouse button or key now held is released. A field is left on the press, so anything
 * shown right then can move the pressed button from under the pointer and lose the click.
 */
export function afterPress(callback: () => void): void {
  const run = () => {
    window.removeEventListener('mouseup', run, true);
    window.removeEventListener('keyup', run, true);
    callback();
  };
  window.addEventListener('mouseup', run, true);
  window.addEventListener('keyup', run, true);
}
