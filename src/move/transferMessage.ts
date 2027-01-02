import { TRANSFER_KEYS, type StoredTexts } from '../storage/oldAddressData';
import type { TransferOutcome } from '../storage/receiveTransfer';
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
 * What is still at the old address only, though the rest was stored: the unsaved invoice, or other versions of invoices
 * (another content, a mark the new address lacks, or the logo for which there was no room).
 */
const LEFT = ['draft', 'versions'] as const;
export type LeftBehind = (typeof LEFT)[number];

/**
 * What became of it, for the old address; the details are shown at the new one. `unknown`: a word of a later Invoo, so
 * the old address can only point there.
 */
export interface TransferResult {
  outcome: 'stored' | 'refused' | 'unknown';
  /** Read only with `stored`; empty when all is at the new address too. */
  left: readonly LeftBehind[] | 'unknown';
}

/** The answer to the old address. Refused data says nothing of what is left: all of it is. */
export function transferResult(outcome: TransferOutcome): TransferResult {
  if (outcome.result !== 'stored') return { outcome: 'refused', left: [] };
  const { draft, report } = outcome;
  const left: Record<LeftBehind, boolean> = {
    draft: draft === 'kept' || draft === 'failed',
    versions: report.kept.length > 0 || report.marked.length > 0 || report.withoutLogo.length > 0,
  };
  return { outcome: 'stored', left: LEFT.filter((what) => left[what]) };
}

export type TransferMessage =
  /** The new address waits for the data. */
  { step: 'ready' } | ({ step: 'data' } & OldAddressContent) | ({ step: 'result' } & TransferResult);

export function transferMessage(message: TransferMessage): object {
  return { type: TYPE, version: VERSION, ...message };
}

function readLeft(value: unknown): TransferResult['left'] {
  if (!Array.isArray(value)) return 'unknown';
  const words = value as unknown[];
  return words.every((word) => LEFT.some((known) => known === word))
    ? LEFT.filter((known) => words.includes(known))
    : 'unknown';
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
    const outcome = own(value, 'outcome');
    return {
      step,
      outcome: outcome === 'stored' || outcome === 'refused' ? outcome : 'unknown',
      left: readLeft(own(value, 'left')),
    };
  }
  if (step !== 'data') return null;
  const [texts, linked] = [readTexts(own(value, 'texts')), own(value, 'linked')];
  return texts !== null && typeof linked === 'boolean' ? { step, texts, linked } : null;
}
