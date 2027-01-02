import { describe, expect, it } from 'vitest';
import { FakeInbox, FakeWindow } from '../test/fakeWindows';
import type { OldAddressContent } from './transferMessage';
import { startReceiver } from './transferReceiver';

const OLD = 'https://terrio-cz.github.io';
const message = (step: string, more: object = {}) => ({ type: 'invoo.transfer', version: 1, step, ...more });
const data = (text: string) => message('data', { texts: { 'invoo.data.v3': text }, linked: false });
const READY = { message: message('ready'), origin: OLD };

/** The receiving page opened from `opener`. */
function receivingPage(opener: FakeWindow | null, failure?: Error) {
  const inbox = new FakeInbox();
  const received: OldAddressContent[] = [];
  const asked = startReceiver({
    opener,
    listen: inbox.listen,
    receive: (content) => {
      received.push(content);
      return failure ? Promise.reject(failure) : Promise.resolve({ outcome: 'stored', left: ['draft'] });
    },
  });
  return { inbox, received, asked };
}

describe('startReceiver', () => {
  it('asks the window that opened it, takes its data once and answers when that is stored', async () => {
    const opener = new FakeWindow();
    const { inbox, received } = receivingPage(opener);
    expect(opener.posted).toEqual([READY]);
    inbox.deliver({ origin: OLD, source: opener, data: data('first') });
    inbox.deliver({ origin: OLD, source: opener, data: data('second') });
    expect(received).toEqual([{ texts: { 'invoo.data.v3': 'first' }, linked: false }]);
    await Promise.resolve();
    expect(opener.posted).toEqual([
      READY,
      { message: message('result', { outcome: 'stored', left: ['draft'] }), origin: OLD },
    ]);
  });

  it('answers with an outcome the old address does not take for stored or refused when storing fails', async () => {
    const opener = new FakeWindow();
    const { inbox } = receivingPage(opener, new TypeError('A later Invoo broke here.'));
    inbox.deliver({ origin: OLD, source: opener, data: data('first') });
    await Promise.resolve();
    expect(opener.posted).toEqual([
      READY,
      { message: message('result', { outcome: 'unknown', left: 'unknown' }), origin: OLD },
    ]);
  });

  it.each([
    ['another address in the window that opened it', 'https://terrio-cz.github.io.example', true],
    ['another window of the old address', OLD, false],
  ])('takes nothing from %s', (_, origin, isOpener) => {
    const opener = new FakeWindow();
    const { inbox, received } = receivingPage(opener);
    inbox.deliver({ origin, source: isOpener ? opener : new FakeWindow(), data: data('planted') });
    expect(received).toEqual([]);
    expect(opener.posted).toEqual([READY]);
  });

  it('still takes the data after a message that is not part of the transfer', () => {
    const opener = new FakeWindow();
    const { inbox, received } = receivingPage(opener);
    inbox.deliver({ origin: OLD, source: opener, data: 'hello' });
    inbox.deliver({ origin: OLD, source: opener, data: data('first') });
    expect(received).toHaveLength(1);
  });

  it('without a window to ask listens to nobody', () => {
    const { inbox, received, asked } = receivingPage(null);
    inbox.deliver({ origin: OLD, source: null, data: data('planted') });
    expect(asked).toBe(false);
    expect(received).toEqual([]);
  });
});
