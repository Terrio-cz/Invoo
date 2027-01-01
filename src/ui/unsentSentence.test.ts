import { afterEach, describe, expect, it, vi } from 'vitest';
import { readUnsent, writeUnsent } from './unsentSentence';

const SENTENCE = { customer: 'Zrnko', description: 'káva', unitPriceCents: 30_000 };
const NOTHING = { customer: '', description: '', unitPriceCents: 0 };

function tabStorage(initial?: string) {
  const values = new Map<string, string>(initial === undefined ? [] : [['invoo.unsent', initial]]);
  vi.stubGlobal('window', {
    sessionStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    },
  });
  return values;
}

describe('the unsent sentence of the tab', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is read back as it was written and removed once it is empty', () => {
    const values = tabStorage();
    writeUnsent(SENTENCE);
    expect(readUnsent()).toEqual(SENTENCE);
    writeUnsent(NOTHING);
    expect(values.size).toBe(0);
  });

  it.each([
    ['broken JSON', '{'],
    ['another type', '["Zrnko"]'],
    ['a number for a text', JSON.stringify({ ...SENTENCE, customer: 1 })],
    ['a text over the field limit', JSON.stringify({ ...SENTENCE, description: 'x'.repeat(301) })],
    ['a fraction of a haléř', JSON.stringify({ ...SENTENCE, unitPriceCents: 1.5 })],
    ['a price over the field limit', JSON.stringify({ ...SENTENCE, unitPriceCents: 100_000_000_001 })],
  ])('ignores %s', (_what, stored) => {
    tabStorage(stored);
    expect(readUnsent()).toBeNull();
  });

  it('stays silent when the storage throws', () => {
    vi.stubGlobal('window', {
      sessionStorage: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      },
    });
    writeUnsent(SENTENCE);
    expect(readUnsent()).toBeNull();
  });
});
