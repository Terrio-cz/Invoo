import { describe, expect, it } from 'vitest';
import { readTransferMessage } from './transferMessage';

const data = (overrides: object = {}) => ({
  type: 'invoo.transfer',
  version: 1,
  step: 'data',
  texts: { 'invoo.data.v3': 'a' },
  linked: false,
  ...overrides,
});

describe('readTransferMessage', () => {
  it.each<[string, unknown]>([
    ['null', null],
    ['a text', 'ready'],
    ['an array', [data()]],
    ['another type', data({ type: 'other' })],
    ['another version', data({ version: 2 })],
    ['an unknown step', data({ step: 'delete' })],
    ['no texts', data({ texts: undefined })],
    ['texts in an array', data({ texts: ['a'] })],
    ['a number for a text', data({ texts: { 'invoo.data.v3': 1 } })],
    ['no word on a linked file', data({ linked: undefined })],
    ['a step it only inherits', Object.create(data()) as unknown],
  ])('refuses %s', (_, value) => {
    expect(readTransferMessage(value)).toBeNull();
  });

  it.each<[object, string, string]>([
    [{ outcome: 'stored', left: 'draft' }, 'stored', 'draft'],
    [{ outcome: 'stored', left: 'nothing', more: 1 }, 'stored', 'nothing'],
    [{ outcome: 'stored', left: 'pictures' }, 'stored', 'unknown'],
    [{ outcome: 'stored' }, 'stored', 'unknown'],
    [{ outcome: 'partly', left: 'nothing' }, 'unknown', 'nothing'],
  ])('reads the answer %j of a later Invoo as far as it knows it', (answer, outcome, left) => {
    const message = { type: 'invoo.transfer', version: 1, step: 'result', ...answer };
    expect(readTransferMessage(message)).toEqual({ step: 'result', outcome, left });
  });

  it('takes only the known keys of the stored texts', () => {
    const texts = JSON.parse(
      '{"invoo.data.v3":"a","invokit.draft.v1":"b","invoo.drive.access.v1":"secret","__proto__":{"invoo.draft.v3":"c"}}',
    ) as unknown;
    expect(readTransferMessage(data({ texts, more: 1 }))).toEqual({
      step: 'data',
      texts: { 'invoo.data.v3': 'a', 'invokit.draft.v1': 'b' },
      linked: false,
    });
  });
});
