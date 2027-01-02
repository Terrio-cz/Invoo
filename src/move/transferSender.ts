import { NEW_ORIGIN } from './addresses';
import { readTransferMessage, transferMessage, type OldAddressContent, type TransferResult } from './transferMessage';

/**
 * `waiting` for the new address to open, `slow` when it takes long (it may still come), `sent` until it answers,
 * `unanswered` when that takes far longer than a transfer does (the answer may still come), `closed` when its window
 * went away before that, `blocked` when the browser opened none. The answers: `done`; `draftLeft`, `versionsLeft` and
 * `bothLeft` when the unsaved invoice or other versions of invoices are still here only; `refused`; and `unclear` for
 * one this page does not know.
 */
export type SenderState = 'idle' | 'waiting' | 'slow' | 'sent' | 'unanswered' | 'blocked' | 'closed' | SenderAnswer;

const LEFT_STATES = ['draftLeft', 'versionsLeft', 'bothLeft'] as const;
export type LeftState = (typeof LEFT_STATES)[number];
const ANSWERS = ['done', ...LEFT_STATES, 'refused', 'unclear'] as const;
type SenderAnswer = (typeof ANSWERS)[number];

function answerOf({ outcome, left }: TransferResult): SenderAnswer {
  if (outcome === 'refused') return 'refused';
  if (outcome !== 'stored' || left === 'unknown') return 'unclear';
  if (left.includes('draft')) return left.includes('versions') ? 'bothLeft' : 'draftLeft';
  return left.includes('versions') ? 'versionsLeft' : 'done';
}

export interface PartnerWindow {
  readonly closed: boolean;
  postMessage(message: unknown, targetOrigin: string): void;
}

export interface WindowMessage {
  origin: string;
  source: unknown;
  data: unknown;
}

export interface SenderPorts {
  /** Opens the receiving page; null when the browser blocks it. */
  open(): PartnerWindow | null;
  /** Returns how to stop listening. */
  listen(handler: (message: WindowMessage) => void): () => void;
  read(): OldAddressContent;
  /** Calls back every second; returns how to stop. */
  everySecond(run: () => void): () => void;
}

const SLOW_AFTER_SECONDS = 10;
/** A transfer takes seconds. A later receiving page that fails without a word must not leave "Přenáším" for good. */
const UNANSWERED_AFTER_SECONDS = 30;

/** Hands the stored texts to the receiving page, and to no other window or address. */
export class TransferSender {
  private state: SenderState = 'idle';
  /** Seconds since the data was sent. */
  private sentFor = 0;
  private stop: () => void = () => undefined;

  constructor(
    private readonly ports: SenderPorts,
    private readonly onState: (state: SenderState) => void,
  ) {}

  /** To be called right in the click, otherwise the browser blocks the window. */
  start(): void {
    this.stop();
    this.stop = () => undefined;
    const partner = this.ports.open();
    if (partner === null) {
      this.change('blocked');
      return;
    }
    this.change('waiting');
    // It goes on after the answer too: a reloaded receiving page asks again and gets what is stored by then.
    const stopListening = this.ports.listen((message) => this.receive(partner, message));
    let seconds = 0;
    const stopTicking = this.ports.everySecond(() => {
      seconds += 1;
      this.sentFor += 1;
      if (partner.closed) {
        this.stop();
        if (!ANSWERS.some((answer) => answer === this.state)) this.change('closed');
      } else if (seconds >= SLOW_AFTER_SECONDS && this.state === 'waiting') this.change('slow');
      else if (this.sentFor >= UNANSWERED_AFTER_SECONDS && this.state === 'sent') this.change('unanswered');
    });
    this.stop = () => {
      stopListening();
      stopTicking();
    };
  }

  private receive(partner: PartnerWindow, { origin, source, data }: WindowMessage): void {
    if (origin !== NEW_ORIGIN || source !== partner) return;
    const message = readTransferMessage(data);
    if (message?.step === 'ready') {
      partner.postMessage(transferMessage({ step: 'data', ...this.ports.read() }), NEW_ORIGIN);
      this.sentFor = 0;
      this.change('sent');
    } else if (message?.step === 'result' && (this.state === 'sent' || this.state === 'unanswered')) {
      this.change(answerOf(message));
    }
  }

  private change(state: SenderState): void {
    if (state === this.state) return;
    this.state = state;
    this.onState(state);
  }
}
