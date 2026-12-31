import { describe, expect, it } from 'vitest';
import { openNewestVersion } from './updates';

describe('opening the newest version where no worker keeps an older one', () => {
  it('reloads the page', async () => {
    let reloads = 0;
    expect(
      await openNewestVersion(
        null,
        () => true,
        () => (reloads += 1),
      ),
    ).toBe('opened');
    expect(reloads).toBe(1);
  });

  it('leaves the page alone while a form with changes is open', async () => {
    let reloads = 0;
    expect(
      await openNewestVersion(
        null,
        () => false,
        () => (reloads += 1),
      ),
    ).toBe('held');
    expect(reloads).toBe(0);
  });
});
