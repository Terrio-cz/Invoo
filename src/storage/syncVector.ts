import type { AppData } from './appData';
import { isRecord, own } from './untrustedJson';

/**
 * Which versions of the linked file a version follows: for every writer (one link of one browser) the number of its
 * last write the version contains. A synchronized folder keeps whichever file came last, also one written without
 * the last changes made elsewhere, and only the vector tells such a file from a later version.
 */
export type SyncVector = Readonly<Record<string, number>>;

const KEY = 'sync';
const MAX_WRITERS = 500;
// What the app makes: a UUID, or eight digits for a content. No name of an object's prototype fits.
const WRITER = /^[0-9a-f-]{8,36}$/;

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value < Number.MAX_SAFE_INTEGER;

/** The vector in the text of a linked file, read as untrusted input; null when it has none or not a valid one. */
export function readVector(text: string): SyncVector | null {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return null;
  }
  const vector = isRecord(file) ? own(file, KEY) : null;
  if (!isRecord(vector)) return null;
  const entries = Object.entries(vector);
  const valid = entries.length > 0 && entries.length <= MAX_WRITERS;
  return valid && entries.every(([writer, count]) => WRITER.test(writer) && isCount(count))
    ? (Object.fromEntries(entries) as SyncVector)
    : null;
}

/** The text of the linked file: a backup anyone can restore, with the vector as one more key. */
export function linkedFileText(data: AppData, vector: SyncVector): string {
  return JSON.stringify({ [KEY]: vector, ...data });
}

/** `vector` contains every write `seen` does. */
export function covers(vector: SyncVector, seen: SyncVector): boolean {
  return Object.entries(seen).every(([writer, count]) => (vector[writer] ?? 0) >= count);
}

/**
 * A write of `writer` above the last number it took (`counter`) was made by another holder of its id: a browser
 * profile that was copied, or put back from an older copy. What that holder wrote is not known here.
 */
export function isSharedWriter(vector: SyncVector | null, writer: string, counter: number): boolean {
  return (vector?.[writer] ?? 0) > counter;
}

/** What contains both versions. */
export function join(one: SyncVector, other: SyncVector | null): SyncVector {
  const writers = Object.keys({ ...one, ...other });
  return Object.fromEntries(writers.map((writer) => [writer, Math.max(one[writer] ?? 0, other?.[writer] ?? 0)]));
}

/**
 * The number of the write after `counter`, the last one of a writer. It moves on by a step that `id`, random in the
 * app, decides: a copy of the browser profile counts on from the same number, and with steps of one two different
 * contents written in the same moment would be one version, loaded elsewhere without a question.
 */
export function nextCount(counter: number, id: string): number {
  const step = Number.parseInt(id.replace(/[^0-9a-f]/g, '').slice(-5), 16);
  return counter + 1 + (Number.isNaN(step) ? 0 : step);
}

/**
 * The vector of the write number `count` of `writer` over a file with the vector `over`: all the writer has seen, the
 * file it replaces, and this write of its own.
 */
export function nextVector(seen: SyncVector, over: SyncVector | null, writer: string, count: number): SyncVector {
  const write = { [writer]: count };
  const next = { ...join(seen, over), ...write };
  // More writers than a file may name: only this one stays, and the other computers ask once.
  return Object.keys(next).length > MAX_WRITERS ? write : next;
}

/**
 * The version of data taken over from the file. Where no vector says it, the content (`canonical`, see canonicalText)
 * names it: every browser that takes such a file over stands at the same version, and a file written without it
 * does not follow.
 */
export function versionOf(vector: SyncVector | null, canonical: string): SyncVector {
  if (vector && Object.keys(vector).length > 0) return vector;
  let hash = 0;
  for (let i = 0; i < canonical.length; i += 1) hash = (Math.imul(hash, 31) + canonical.charCodeAt(i)) | 0;
  return { [(hash >>> 0).toString(16).padStart(8, '0')]: 1 };
}
