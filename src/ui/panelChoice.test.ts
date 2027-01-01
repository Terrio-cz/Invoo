import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../storage/memoryStorage';
import { isFlag, isOneOf, isWholeWithin, readPanelChoice, writePanelChoice, type ChoiceChecks } from './panelChoice';

interface Choice {
  open: boolean;
  kind: 'month' | 'year';
  month: number;
}

const CHECKS: ChoiceChecks<Choice> = { open: isFlag, kind: isOneOf(['month', 'year']), month: isWholeWithin(1, 12) };
const KEY = 'invoo.panel.test';

function storing(text: string): MemoryStorage {
  const storage = new MemoryStorage();
  storage.setItem(KEY, text);
  return storage;
}

describe('what the user picked in a panel', () => {
  it('is read back as it was written', () => {
    const storage = new MemoryStorage();
    writePanelChoice(storage, 'test', { open: true, month: 3 });
    expect(readPanelChoice(storage, 'test', CHECKS)).toEqual({ open: true, month: 3 });
    expect(readPanelChoice(storage, 'other', CHECKS)).toEqual({});
  });

  it.each([
    ['a value the panel does not offer', '{"kind":"week","month":13,"open":"yes"}', {}],
    ['a number that is not whole', '{"month":1.5,"kind":"year"}', { kind: 'year' }],
    ['a key the panel does not know', '{"open":true,"other":1}', { open: true }],
    ['a key of every object', '{"__proto__":{"open":true},"constructor":1}', {}],
    ['something else than an object', '[true]', {}],
    ['a text that is not JSON', '{open', {}],
  ])('leaves out %s', (_case, stored, choice) => {
    expect(readPanelChoice(storing(stored), 'test', CHECKS)).toEqual(choice);
  });

  it('is empty, and nothing fails, where the browser refuses the storage', () => {
    const refusing = new MemoryStorage();
    refusing.failWrites = true;
    expect(() => writePanelChoice(refusing, 'test', { open: true })).not.toThrow();
    expect(readPanelChoice(refusing, 'test', CHECKS)).toEqual({});
    const broken = {
      getItem: () => {
        throw new DOMException('denied', 'SecurityError');
      },
    } as unknown as Storage;
    expect(readPanelChoice(broken, 'test', CHECKS)).toEqual({});
    expect(readPanelChoice(null, 'test', CHECKS)).toEqual({});
    expect(() => writePanelChoice(null, 'test', { open: true })).not.toThrow();
  });
});
