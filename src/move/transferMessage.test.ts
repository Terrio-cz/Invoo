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
    ['an unknown outcome', { type: 'invoo.transfer', version: 1, step: 'result', outcome: 'ok' }],
    ['a step it only inherits', Object.create(data()) as unknown],
  ])('refuses %s', (_, value) => {
    expect(readTransferMessage(value)).toBeNull();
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
