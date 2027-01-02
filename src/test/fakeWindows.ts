import type { WindowMessage } from '../move/transferSender';

/** Another window: what was posted to it and for which address. */
export class FakeWindow {
  closed = false;
  readonly posted: { message: unknown; origin: string }[] = [];

  postMessage(message: unknown, origin: string): void {
    this.posted.push({ message, origin });
  }
}

/** The messages a page gets. */
export class FakeInbox {
  private handlers: ((message: WindowMessage) => void)[] = [];

  readonly listen = (handler: (message: WindowMessage) => void) => {
    this.handlers.push(handler);
    return () => {
      this.handlers = this.handlers.filter((other) => other !== handler);
    };
  };

  deliver(message: WindowMessage): void {
    for (const handler of this.handlers) handler(message);
  }
}
