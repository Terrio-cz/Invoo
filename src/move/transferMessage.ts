import { TRANSFER_KEYS, type StoredTexts } from '../storage/oldAddressData';
import { isRecord, own } from '../storage/untrustedJson';

// The page at the old address is published by hand and may stay at this version for years: whatever changes here,
// version 1 has to be read.
const TYPE = 'invoo.transfer';
const VERSION = 1;

/** Stored texts as they are: the new address, which is kept up to date, does all the reading. */
export interface OldAddressContent {
  texts: StoredTexts;
  /** The old address had a linked file or Google Drive; only that fact is told. */
  linked: boolean;
}

/**
 * What became of it, for the old address; the details are shown at the new one. `unknown`: a word of a later Invoo, so
 * the old address can only point there.
 */
export interface TransferResult {
  outcome: 'stored' | 'refused' | 'unknown';
  /** What still is at the old address only, though the rest may have been stored. */
  left: 'nothing' | 'draft' | 'unknown';
}

export type TransferMessage =
  /** The new address waits for the data. */
  { step: 'ready' } | ({ step: 'data' } & OldAddressContent) | ({ step: 'result' } & TransferResult);

export function transferMessage(message: TransferMessage): object {
  return { type: TYPE, version: VERSION, ...message };
}

function readTexts(value: unknown): StoredTexts | null {
  if (!isRecord(value)) return null;
  const texts: StoredTexts = {};
  for (const key of TRANSFER_KEYS) {
    const text = own(value, key);
    if (text === undefined) continue;
    if (typeof text !== 'string') return null;
    texts[key] = text;
  }
  return texts;
}

/** A message of the transfer; null for anything else. Only what is named here is taken from it. */
export function readTransferMessage(value: unknown): TransferMessage | null {
  if (!isRecord(value) || own(value, 'type') !== TYPE || own(value, 'version') !== VERSION) return null;
  const step = own(value, 'step');
  if (step === 'ready') return { step };
  if (step === 'result') {
    const [outcome, left] = [own(value, 'outcome'), own(value, 'left')];
    return {
      step,
      outcome: outcome === 'stored' || outcome === 'refused' ? outcome : 'unknown',
      left: left === 'nothing' || left === 'draft' ? left : 'unknown',
    };
  }
  if (step !== 'data') return null;
  const [texts, linked] = [readTexts(own(value, 'texts')), own(value, 'linked')];
  return texts !== null && typeof linked === 'boolean' ? { step, texts, linked } : null;
}
