import { LIMITS } from '../domain/limits';
import { readStoredChange } from './appDataStorage';
import type { RemoteContent } from './syncDecision';

/** Why the file could not be read or written: `failed` covers a lock, a full disk and anything unknown. */
export type FileProblem = 'missing' | 'permission' | 'failed';

export function fileProblem(error: unknown): FileProblem {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotFoundError') return 'missing';
  return name === 'NotAllowedError' || name === 'SecurityError' ? 'permission' : 'failed';
}

/** Reads the file as untrusted input. Throws only when the permission is gone, which is no property of the file. */
export async function readLinkedFile(handle: FileSystemFileHandle): Promise<RemoteContent> {
  let text: string;
  try {
    const file = await handle.getFile();
    if (file.size > LIMITS.fileBytes) return { kind: 'tooLarge' };
    text = await file.text();
  } catch (error) {
    const problem = fileProblem(error);
    if (problem === 'permission') throw error;
    return { kind: problem === 'missing' ? 'missing' : 'unreadable' };
  }
  if (text.trim() === '') return { kind: 'empty', text };
  const change = readStoredChange(text);
  if (change.kind === 'data') return { kind: 'data', data: change.data, text };
  return change.kind === 'newer' ? { kind: 'newer' } : { kind: 'invalid', text };
}

async function stillHolds(handle: FileSystemFileHandle, expected: string): Promise<boolean> {
  const file = await handle.getFile();
  return file.size <= LIMITS.fileBytes && (await file.text()) === expected;
}

/**
 * Replaces the content of the file, but only while it still is `expected`. The browser writes to a temporary file and
 * swaps it in on close(), so the check comes right before that: `changed` and any error leave the file as it was.
 */
export async function replaceLinkedFile(
  handle: FileSystemFileHandle,
  text: string,
  expected: string,
): Promise<'written' | 'changed'> {
  const writable = await handle.createWritable();
  let unchanged: boolean;
  try {
    await writable.write(text);
    unchanged = await stillHolds(handle, expected);
    if (unchanged) await writable.close();
  } catch (error) {
    await discard(writable);
    throw error;
  }
  if (!unchanged) await discard(writable);
  return unchanged ? 'written' : 'changed';
}

async function discard(writable: FileSystemWritableFileStream): Promise<void> {
  try {
    await writable.abort();
  } catch {
    // Already closed by the failure; the file itself is untouched either way.
  }
}
