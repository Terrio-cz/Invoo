import { describe, expect, it } from 'vitest';
import { onEnter } from './onEnter';

/** What a keydown did: whether the action ran, and whether the browser may still turn the key into a click. */
function press(key: string, { repeat = false, isComposing = false } = {}) {
  const outcome = { ran: false, prevented: false };
  const event = { key, repeat, nativeEvent: { isComposing }, preventDefault: () => (outcome.prevented = true) };
  onEnter(event, () => (outcome.ran = true));
  return outcome;
}

describe('onEnter', () => {
  it('runs the action on Enter instead of the browser', () => {
    expect(press('Enter')).toEqual({ ran: true, prevented: true });
  });

  it('neither runs nor clicks while Enter is held', () => {
    expect(press('Enter', { repeat: true })).toEqual({ ran: false, prevented: true });
  });

  it.each([
    { name: 'Enter that confirms a composed character', key: 'Enter', isComposing: true },
    { name: 'another key', key: ' ', isComposing: false },
  ])('leaves $name to the browser', ({ key, isComposing }) => {
    expect(press(key, { isComposing })).toEqual({ ran: false, prevented: false });
  });
});
