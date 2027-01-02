import { OLD_ORIGIN } from './addresses';
import { readTransferMessage, transferMessage, type OldAddressContent, type TransferResult } from './transferMessage';
import type { PartnerWindow, WindowMessage } from './transferSender';

export interface ReceiverPorts {
  /** The window that opened this page; null when none did, or when this page is embedded in another one. */
  opener: Pick<PartnerWindow, 'postMessage'> | null;
  /** Returns how to stop listening. */
  listen(handler: (message: WindowMessage) => void): () => void;
  /** Stores what came and says what became of it; rejects when that failed in a way nobody foresaw. */
  receive(content: OldAddressContent): Promise<TransferResult>;
}

/**
 * Asks the old address for its data and takes one answer, only from the window that opened this page and only while
 * that window shows the old address. False when there is nobody to ask.
 */
export function startReceiver(ports: ReceiverPorts): boolean {
  const { opener } = ports;
  if (opener === null) return false;
  const stop = ports.listen(({ origin, source, data }) => {
    if (origin !== OLD_ORIGIN || source !== opener) return;
    const message = readTransferMessage(data);
    if (message?.step !== 'data') return;
    stop();
    const answer = (result: TransferResult) =>
      opener.postMessage(transferMessage({ step: 'result', ...result }), OLD_ORIGIN);
    void ports.receive({ texts: message.texts, linked: message.linked }).then(
      answer,
      // Whether anything was stored is not known then: the old address sends the user to look here.
      () => answer({ outcome: 'unknown', left: 'unknown' }),
    );
  });
  opener.postMessage(transferMessage({ step: 'ready' }), OLD_ORIGIN);
  return true;
}
