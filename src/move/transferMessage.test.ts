import { describe, expect, it } from 'vitest';
import type { MergeReport } from '../storage/mergeAppData';
import type { DraftOutcome } from '../storage/receiveTransfer';
import { readTransferMessage, transferResult } from './transferMessage';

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

  it.each<[object, string, string[] | string]>([
    [{ outcome: 'stored', left: ['draft'] }, 'stored', ['draft']],
    [{ outcome: 'stored', left: [], more: 1 }, 'stored', []],
    [{ outcome: 'stored', left: ['versions', 'draft', 'versions'] }, 'stored', ['draft', 'versions']],
    [{ outcome: 'stored', left: ['draft', 'pictures'] }, 'stored', 'unknown'],
    [{ outcome: 'stored', left: 'draft' }, 'stored', 'unknown'],
    [{ outcome: 'stored', left: { 0: 'draft', length: 1 } }, 'stored', 'unknown'],
    [{ outcome: 'stored' }, 'stored', 'unknown'],
    [{ outcome: 'partly', left: [] }, 'unknown', []],
  ])('reads the answer %j of a later Invoo as far as it knows it', (answer, outcome, left) => {
    const message = { type: 'invoo.transfer', version: 1, step: 'result', ...answer };
    expect(readTransferMessage(message)).toEqual({ step: 'result', outcome, left });
  });

  it.each<[string, Partial<MergeReport>, DraftOutcome, string[]]>([
    ['nothing', {}, 'stored', []],
    ['an unsaved invoice another one stood in the way of', {}, 'kept', ['draft']],
    ['an unsaved invoice that did not fit', {}, 'failed', ['draft']],
    ['another version of an invoice', { kept: [{ number: '001', from: '001' }] }, 'none', ['versions']],
    ['a mark of an invoice', { marked: [{ number: '001', marks: ['paid'] }] }, 'finished', ['versions']],
    ['the logo of an invoice that came without it', { withoutLogo: ['001'] }, 'none', ['versions']],
    ['an unsaved invoice and a version', { kept: [{ number: '001', from: '001' }] }, 'kept', ['draft', 'versions']],
  ])('tells the old address that %s is left there only', (_, report, draft, left) => {
    const all: MergeReport = {
      invoices: 1,
      alreadyHere: 0,
      kept: [],
      marked: [],
      renumbered: [{ from: '002', to: '002 (stará adresa)' }],
      movedIds: new Map(),
      profile: 'kept',
      withoutLogo: [],
      ...report,
    };
    expect(transferResult({ result: 'stored', report: all, draft, linked: false })).toEqual({
      outcome: 'stored',
      left,
    });
  });

  it('tells the old address of a refusal without a word on what is left', () => {
    expect(transferResult({ result: 'refused', reason: 'noRoom' })).toEqual({ outcome: 'refused', left: [] });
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
