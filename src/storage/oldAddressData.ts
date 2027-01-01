import type { Invoice } from '../domain/invoice';
import { LIMITS } from '../domain/limits';
import { emptyAppData, type AppData } from './appData';
import {
  BROKEN_DATA_KEY,
  DATA_KEY,
  DRAFT_KEY,
  LEGACY_DATA_KEY,
  LEGACY_DRAFT_KEY,
  loadAppData,
  loadDraft,
  PREVIOUS_BROKEN_KEY,
  PREVIOUS_DATA_KEY,
  PREVIOUS_DRAFT_KEY,
  readStoredChange,
} from './appDataStorage';
import { isBlankDraft } from './blankDraft';
import { MemoryStorage } from './memoryStorage';
import { isBlank } from './syncDecision';

/** All that ever leaves the old address: the data and the unsaved new invoice, never an access to Google Drive. */
export const TRANSFER_KEYS = [
  DATA_KEY,
  PREVIOUS_DATA_KEY,
  LEGACY_DATA_KEY,
  DRAFT_KEY,
  PREVIOUS_DRAFT_KEY,
  LEGACY_DRAFT_KEY,
] as const;

export type StoredTexts = Partial<Record<(typeof TRANSFER_KEYS)[number], string>>;

/** Only reading is asked for, so the type keeps the old data from being written. */
type ReadableStorage = Pick<Storage, 'getItem'>;

/** `empty`: nothing the user entered. `newer`: a newer Invoo than this one stored it. */
export type OldDataState = 'ok' | 'empty' | 'unreadable' | 'newer' | 'tooLarge';

export interface OldData {
  state: OldDataState;
  data: AppData;
  /** The unsaved new invoice; null when there is none or nothing is filled in. */
  draft: Invoice | null;
}

/**
 * Stored data the transfer leaves out: unreadable, saved by an older Invoo next to the current data, or an unsaved
 * invoice whose data is unreadable, so that nothing is sent.
 */
export interface AsideText {
  kind: 'unreadable' | 'olderTab' | 'draft';
  text: string;
}

export function readStoredTexts(storage: ReadableStorage): StoredTexts {
  const texts: StoredTexts = {};
  for (const key of TRANSFER_KEYS) {
    const text = storage.getItem(key);
    if (text !== null) texts[key] = text;
  }
  return texts;
}

/** The text the data is read from; null when there is none. */
export function sourceText(texts: StoredTexts): string | null {
  return texts[DATA_KEY] ?? texts[PREVIOUS_DATA_KEY] ?? texts[LEGACY_DATA_KEY] ?? null;
}

/**
 * Reads the texts as the app itself would, on a copy: loading migrates and writes, and the storage they come from has
 * to stay as it is.
 */
export function readOldData(texts: StoredTexts): OldData {
  const nothing = { data: emptyAppData(), draft: null };
  const entries = Object.entries(texts).filter((entry): entry is [string, string] => entry[1] !== undefined);
  const size = entries.reduce((sum, [, text]) => sum + text.length, 0);
  if (size > LIMITS.fileBytes) return { ...nothing, state: 'tooLarge' };
  const copy = new MemoryStorage();
  for (const [key, text] of entries) copy.setItem(key, text);
  const { data, recovered, newer } = loadAppData(copy);
  if (newer) return { ...nothing, state: 'newer' };
  if (recovered) return { ...nothing, state: 'unreadable' };
  const stored = loadDraft(copy);
  const draft = stored && !isBlankDraft(stored) ? stored : null;
  return { state: isBlank(data) && draft === null ? 'empty' : 'ok', data, draft };
}

/** What the transfer does not take, each text once, to be offered as files. */
export function leftAside(storage: ReadableStorage): AsideText[] {
  const aside: AsideText[] = [];
  const add = (kind: AsideText['kind'], text: string | null) => {
    if (text !== null && !aside.some((other) => other.text === text)) aside.push({ kind, text });
  };
  const texts = readStoredTexts(storage);
  const source = sourceText(texts);
  if (source !== null && readStoredChange(source).kind === 'unreadable') add('unreadable', source);
  const legacy = texts[LEGACY_DATA_KEY] ?? null;
  if (legacy !== null && readStoredChange(legacy).kind === 'unreadable') add('unreadable', legacy);
  add('unreadable', storage.getItem(BROKEN_DATA_KEY));
  add('unreadable', storage.getItem(PREVIOUS_BROKEN_KEY));
  if (texts[DATA_KEY] !== undefined) add('olderTab', texts[PREVIOUS_DATA_KEY] ?? null);
  if (readOldData(texts).state === 'unreadable') {
    const { draft } = readOldData({
      ...texts,
      [DATA_KEY]: undefined,
      [PREVIOUS_DATA_KEY]: undefined,
      [LEGACY_DATA_KEY]: undefined,
    });
    // For the user to read: no Invoo takes an unsaved invoice from a file.
    if (draft) add('draft', JSON.stringify(draft, null, 2));
  }
  return aside;
}
