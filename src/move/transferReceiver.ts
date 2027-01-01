import { OLD_ORIGIN } from './addresses';
import { readTransferMessage, transferMessage, type OldAddressContent } from './transferMessage';
import type { PartnerWindow, WindowMessage } from './transferSender';

export interface ReceiverPorts {
  /** The window that opened this page; null when none did, or when this page is embedded in another one. */
  opener: Pick<PartnerWindow, 'postMessage'> | null;
  /** Returns how to stop listening. */
  listen(handler: (message: WindowMessage) => void): () => void;
  /** Stores what came and says whether it is stored. */
  receive(content: OldAddressContent): 'stored' | 'refused';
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
    const outcome = ports.receive({ texts: message.texts, linked: message.linked });
    opener.postMessage(transferMessage({ step: 'result', outcome }), OLD_ORIGIN);
  });
  opener.postMessage(transferMessage({ step: 'ready' }), OLD_ORIGIN);
  return true;
}
