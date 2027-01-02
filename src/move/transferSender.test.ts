import { describe, expect, it } from 'vitest';
import { FakeInbox, FakeWindow } from '../test/fakeWindows';
import { TransferSender, type SenderState } from './transferSender';

const NEW = 'https://invoo.cz';
const message = (step: string, more: object = {}) => ({ type: 'invoo.transfer', version: 1, step, ...more });

/** The page at the old address; `windows` are what each click opens. */
function oldPage(...windows: (FakeWindow | null)[]) {
  const inbox = new FakeInbox();
  const states: SenderState[] = [];
  const ticks = new Set<() => void>();
  const stored = { 'invoo.data.v3': 'first' };
  const sender = new TransferSender(
    {
      open: () => windows.shift() ?? null,
      listen: inbox.listen,
      read: () => ({ texts: { ...stored }, linked: true }),
      everySecond: (run) => {
        ticks.add(run);
        return () => ticks.delete(run);
      },
    },
    (state) => states.push(state),
  );
  const pass = (seconds: number) => {
    for (let i = 0; i < seconds; i += 1) ticks.forEach((run) => run());
  };
  return { sender, inbox, states, stored, pass };
}

const sentData = (text: string) => ({
  message: message('data', { texts: { 'invoo.data.v3': text }, linked: true }),
  origin: NEW,
});

describe('TransferSender', () => {
  it('sends the stored texts to the page it opened once that asks, and tells how it ended', () => {
    const receiver = new FakeWindow();
    const { sender, inbox, states } = oldPage(receiver);
    sender.start();
    expect(receiver.posted).toEqual([]);
    inbox.deliver({ origin: NEW, source: receiver, data: message('ready') });
    expect(receiver.posted).toEqual([sentData('first')]);
    inbox.deliver({ origin: NEW, source: receiver, data: message('result', { outcome: 'stored', left: [] }) });
    expect(states).toEqual(['waiting', 'sent', 'done']);
  });

  it.each<[string, object, SenderState]>([
    ['the unsaved invoice stayed here', { outcome: 'stored', left: ['draft'] }, 'draftLeft'],
    ['other versions of invoices stayed here', { outcome: 'stored', left: ['versions'] }, 'versionsLeft'],
    [
      'the unsaved invoice and other versions stayed here',
      { outcome: 'stored', left: ['versions', 'draft'] },
      'bothLeft',
    ],
    ['something stayed here that it does not know', { outcome: 'stored', left: ['pictures'] }, 'unclear'],
    ['it is told what stayed here in a way it does not know', { outcome: 'stored', left: 'nothing' }, 'unclear'],
    ['it ended in a way it does not know', { outcome: 'partly' }, 'unclear'],
  ])('does not call it done when %s', (_, answer, state) => {
    const receiver = new FakeWindow();
    const { sender, inbox, states, pass } = oldPage(receiver);
    sender.start();
    inbox.deliver({ origin: NEW, source: receiver, data: message('ready') });
    inbox.deliver({ origin: NEW, source: receiver, data: message('result', answer) });
    receiver.closed = true;
    pass(1);
    expect(states).toEqual(['waiting', 'sent', state]);
  });

  it.each([
    ['another address in the opened window', 'https://invoo.cz.example', true],
    ['the unencrypted new address', 'http://invoo.cz', true],
    ['another window of the new address', NEW, false],
  ])('sends nothing to %s', (_, origin, opened) => {
    const receiver = new FakeWindow();
    const stranger = new FakeWindow();
    const { sender, inbox, states } = oldPage(receiver);
    sender.start();
    inbox.deliver({ origin, source: opened ? receiver : stranger, data: message('ready') });
    expect([...receiver.posted, ...stranger.posted]).toEqual([]);
    expect(states).toEqual(['waiting']);
  });

  it('sends what is stored by then when the receiving page is reloaded', () => {
    const receiver = new FakeWindow();
    const { sender, inbox, states, stored } = oldPage(receiver);
    sender.start();
    inbox.deliver({ origin: NEW, source: receiver, data: message('ready') });
    inbox.deliver({ origin: NEW, source: receiver, data: message('result', { outcome: 'refused', left: [] }) });
    stored['invoo.data.v3'] = 'second';
    inbox.deliver({ origin: NEW, source: receiver, data: message('ready') });
    expect(receiver.posted).toEqual([sentData('first'), sentData('second')]);
    expect(states).toEqual(['waiting', 'sent', 'refused', 'sent']);
  });

  it('says when the browser opened no window, and the next click tries again', () => {
    const { sender, states } = oldPage(null, new FakeWindow());
    sender.start();
    sender.start();
    expect(states).toEqual(['blocked', 'waiting']);
  });

  it('still answers a page that opens after the hint that it takes long', () => {
    const receiver = new FakeWindow();
    const { sender, inbox, states, pass } = oldPage(receiver);
    sender.start();
    pass(9);
    expect(states).toEqual(['waiting']);
    pass(1);
    expect(states).toEqual(['waiting', 'slow']);
    inbox.deliver({ origin: NEW, source: receiver, data: message('ready') });
    expect(receiver.posted).toEqual([sentData('first')]);
  });

  it('says that it takes long when no answer comes for 30 seconds, and takes a late answer all the same', () => {
    const receiver = new FakeWindow();
    const { sender, inbox, states, pass } = oldPage(receiver);
    sender.start();
    pass(20);
    inbox.deliver({ origin: NEW, source: receiver, data: message('ready') });
    pass(29);
    expect(states).toEqual(['waiting', 'slow', 'sent']);
    pass(1);
    expect(states).toEqual(['waiting', 'slow', 'sent', 'unanswered']);
    inbox.deliver({ origin: NEW, source: receiver, data: message('result', { outcome: 'stored', left: [] }) });
    expect(states.at(-1)).toBe('done');
  });

  it('says when the window was closed before the answer', () => {
    const receiver = new FakeWindow();
    const { sender, inbox, states, pass } = oldPage(receiver);
    sender.start();
    inbox.deliver({ origin: NEW, source: receiver, data: message('ready') });
    receiver.closed = true;
    pass(1);
    expect(states).toEqual(['waiting', 'sent', 'closed']);
  });

  it('keeps the good news when the window is closed afterwards', () => {
    const receiver = new FakeWindow();
    const { sender, inbox, states, pass } = oldPage(receiver);
    sender.start();
    inbox.deliver({ origin: NEW, source: receiver, data: message('ready') });
    inbox.deliver({ origin: NEW, source: receiver, data: message('result', { outcome: 'stored', left: [] }) });
    receiver.closed = true;
    pass(1);
    expect(states.at(-1)).toBe('done');
  });
});
