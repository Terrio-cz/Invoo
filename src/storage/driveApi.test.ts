import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DriveApi } from './driveApi';

const MB = 1024 * 1024;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Google answers every request after so many seconds, unless it is given up before. */
function slow(seconds: number, answer: () => Response): DriveApi {
  const fetch = (_url: string, init: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      setTimeout(() => resolve(answer()), seconds * 1_000);
      init.signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
    });
  return new DriveApi({ tokens: { tokenFor: () => 'a', drop: () => {} }, fetch, isOnline: () => true });
}

const outcome = async (work: Promise<unknown>) => {
  const settled = work.then(
    () => 'done',
    (error: Error) => error.message,
  );
  await vi.advanceTimersByTimeAsync(600_000);
  return settled;
};

describe('DriveApi on a slow connection', () => {
  const written = () => Response.json({ headRevisionId: '1', md5Checksum: 'a' });

  // 4 MB at 32 kB/s take 131 s.
  it.each([
    ['a small content for a minute', 1_000, 59, 'done'],
    ['a small content no longer than that', 1_000, 61, 'Google Drive: failed'],
    ['4 MB for two minutes', 4 * MB, 120, 'done'],
    ['4 MB no longer than it could take', 4 * MB, 140, 'Google Drive: failed'],
  ])('waits for the write of %s', async (_case, size, seconds, expected) => {
    expect(await outcome(slow(seconds, written).replace('jana', 'file-1', 'x'.repeat(size)))).toBe(expected);
  });

  it('waits for 4 MB to be read too', async () => {
    const api = slow(120, () => new Response('{}'));
    expect(await outcome(api.content('jana', 'file-1', 4 * MB))).toBe('done');
  });
});
