import { LIMITS } from '../domain/limits';
import { FINGERPRINT } from './invoiceFingerprint';
import { readStoredRecord, writeStoredRecord } from './storedJson';
import { own } from './untrustedJson';

/**
 * Where the receiving page keeps what it brought. A key of its own, not a part of the data: it is in no backup, linked
 * file or Google Drive, and is valid for the invoices of this browser only.
 */
export const TRANSFER_MEMORY_KEY = 'invoo.transfer.v1';
const VERSION = 1;
/** About 40 characters each, so at most 0,4 MB of the storage. */
const MAX_ENTRIES = LIMITS.invoices;

/** The fingerprint an invoice had where it came from, and the id it has here; the oldest first. */
export type TransferMemory = ReadonlyMap<string, string>;

/** What is remembered; nothing when the stored text is not what this page writes. */
export function readTransferMemory(storage: Storage): TransferMemory {
  const nothing = new Map<string, string>();
  const record = readStoredRecord(storage, TRANSFER_MEMORY_KEY);
  const moved = record !== null && own(record, 'version') === VERSION ? own(record, 'moved') : null;
  if (!Array.isArray(moved) || moved.length > MAX_ENTRIES) return nothing;
  const memory = new Map<string, string>();
  for (const entry of moved as unknown[]) {
    const [print, id, ...more] = Array.isArray(entry) ? (entry as unknown[]) : [];
    if (typeof print !== 'string' || !FINGERPRINT.test(print) || more.length > 0) return nothing;
    if (typeof id !== 'string' || id.length > LIMITS.text) return nothing;
    memory.set(print, id);
  }
  return memory;
}

/**
 * Remembers where the invoices that `came` are, and forgets those that are no longer `present`. False when the browser
 * refused; what was remembered before then stays.
 */
export function writeTransferMemory(
  storage: Storage,
  memory: TransferMemory,
  came: Iterable<readonly [print: string, id: string]>,
  present: ReadonlySet<string>,
): boolean {
  const next = new Map([...memory].filter(([, id]) => present.has(id)));
  for (const [print, id] of came) next.set(print, id);
  return writeStoredRecord(storage, TRANSFER_MEMORY_KEY, { version: VERSION, moved: [...next].slice(-MAX_ENTRIES) });
}
