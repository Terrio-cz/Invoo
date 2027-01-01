import { LIMITS } from '../domain/limits';
import { readStoredChange } from './appDataStorage';
import type { RemoteContent } from './syncDecision';

/**
 * Why the file could not be read or written: `failed` covers a lock, a full disk and anything unknown. `offline` and
 * `full` (no room left there) are told apart only for a file on Google Drive.
 */
export type FileProblem = 'missing' | 'permission' | 'failed' | 'offline' | 'full';

export function fileProblem(error: unknown): FileProblem {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotFoundError') return 'missing';
  return name === 'NotAllowedError' || name === 'SecurityError' ? 'permission' : 'failed';
}

// A synchronizing program may keep a read waiting for a download that never comes, and every tab with it.
export const READ_LIMIT_MS = 30_000;

/** The text of the file, or null for one over the size limit. Only for reads: a write is never left running. */
async function readText(handle: FileSystemFileHandle): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('The file read did not finish.')), READ_LIMIT_MS);
  });
  const read = async () => {
    const file = await handle.getFile();
    return file.size > LIMITS.fileBytes ? null : file.text();
  };
  try {
    return await Promise.race([read(), limit]);
  } finally {
    clearTimeout(timer);
  }
}

/** Reads the file as untrusted input. Throws only when the permission is gone, which is no property of the file. */
export async function readLinkedFile(handle: FileSystemFileHandle): Promise<RemoteContent> {
  let text: string | null;
  try {
    text = await readText(handle);
  } catch (error) {
    const problem = fileProblem(error);
    if (problem === 'permission') throw error;
    return { kind: problem === 'missing' ? 'missing' : 'unreadable' };
  }
  return text === null ? { kind: 'tooLarge' } : remoteContent(text);
}

/** What a text read from the file holds. */
export function remoteContent(text: string): RemoteContent {
  if (text.trim() === '') return { kind: 'empty', text };
  const change = readStoredChange(text);
  if (change.kind === 'data') return { kind: 'data', data: change.data, text };
  return change.kind === 'newer' ? { kind: 'newer' } : { kind: 'invalid', text };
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
    unchanged = (await readText(handle)) === expected;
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
