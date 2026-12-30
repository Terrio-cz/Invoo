import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchAresCompany, type AresDeps } from './aresClient';

const ICO = '00001121';
const URL_FOR_ICO = 'https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/00001121';
const COMPANY_JSON = '{"ico":"00001121","obchodniJmeno":"Smyšlená pekárna s.r.o."}';

/** The network: records the requested URLs and answers as `answer` says. */
function network(answer: (init: RequestInit) => Promise<Response>, online = true) {
  const urls: string[] = [];
  const inits: RequestInit[] = [];
  const deps: AresDeps = {
    fetch: (url, init) => {
      urls.push(url);
      inits.push(init);
      return answer(init);
    },
    isOnline: () => online,
  };
  return { urls, inits, deps };
}

const respond = (status: number, body: BodyInit) => network(() => Promise.resolve(new Response(body, { status })));

/** Never answers, and rejects on abort like the browser's fetch. */
const silent = () =>
  network(
    ({ signal }) =>
      new Promise((_, reject) => {
        signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      }),
  );

const lookup = (ico: string, deps: AresDeps, signal = new AbortController().signal) =>
  fetchAresCompany(ico, signal, deps);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('fetchAresCompany', () => {
  it.each(['', '00001122', '0000112', '../00001121', '00001121/../00000400', '00001121?x=1', '００００１１２１'])(
    'sends nothing for the invalid IČO "%s"',
    async (ico) => {
      const { deps, urls } = respond(200, COMPANY_JSON);
      expect(await lookup(ico, deps)).toEqual({ kind: 'invalidIco' });
      expect(urls).toEqual([]);
    },
  );

  it('requests one URL with the bare digits of a spaced IČO', async () => {
    const { deps, urls } = respond(200, COMPANY_JSON);
    expect(await lookup(' 000 011 21 ', deps)).toMatchObject({
      kind: 'found',
      company: { name: 'Smyšlená pekárna s.r.o.', ico: '00001121' },
    });
    expect(urls).toEqual([URL_FOR_ICO]);
  });

  it('sends no cookies, referrer or extra header, and bypasses the HTTP cache', async () => {
    const { deps, inits } = respond(200, COMPANY_JSON);
    await lookup(ICO, deps);
    expect(inits).toEqual([
      {
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        redirect: 'error',
        signal: expect.any(AbortSignal) as AbortSignal,
      },
    ]);
  });

  it.each([
    { answer: 'a 404 of an unknown IČO', status: 404, body: '{"kod":"NENALEZENO"}', kind: 'notFound' },
    { answer: 'a 404 of a moved service', status: 404, body: '<h1>Not Found</h1>', kind: 'unavailable' },
    { answer: 'a 404 for another reason', status: 404, body: '{"kod":"OBECNA_CHYBA"}', kind: 'unavailable' },
    { answer: 'a server error', status: 500, body: COMPANY_JSON, kind: 'unavailable' },
    { answer: 'a page instead of JSON', status: 200, body: '<h1>Odstávka</h1>', kind: 'invalidResponse' },
    { answer: 'JSON of another shape', status: 200, body: '[]', kind: 'invalidResponse' },
  ])('reports $answer as $kind', async ({ status, body, kind }) => {
    expect(await lookup(ICO, respond(status, body).deps)).toEqual({ kind });
  });

  it.each([
    { online: true, kind: 'unavailable' },
    { online: false, kind: 'offline' },
  ])('reports a failed connection as $kind when online is $online', async ({ online, kind }) => {
    const { deps } = network(() => Promise.reject(new TypeError('Failed to fetch')), online);
    expect(await lookup(ICO, deps)).toEqual({ kind });
  });

  it('gives up after 10 seconds without an answer', async () => {
    const result = lookup(ICO, silent().deps);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toEqual({ kind: 'timeout' });
  });

  it('gives up after 10 seconds when the body never ends', async () => {
    const body = new ReadableStream({
      start: (controller) => controller.enqueue(new TextEncoder().encode('{"ico":')),
    });
    const result = lookup(ICO, respond(200, body).deps);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toEqual({ kind: 'timeout' });
  });

  it.each([
    { size: 262_144, kind: 'found' },
    { size: 262_145, kind: 'invalidResponse' },
  ])('answers a body of $size bytes with $kind', async ({ size, kind }) => {
    const body = new Uint8Array(size).fill(32);
    body.set(new TextEncoder().encode(COMPANY_JSON));
    expect(await lookup(ICO, respond(200, body).deps)).toMatchObject({ kind });
  });

  it('stops the download of a body that is too large', async () => {
    const cancelled = vi.fn();
    const body = new ReadableStream({
      pull: (controller) => controller.enqueue(new Uint8Array(64 * 1024).fill(32)),
      cancel: cancelled,
    });
    expect(await lookup(ICO, respond(200, body).deps)).toEqual({ kind: 'invalidResponse' });
    expect(cancelled).toHaveBeenCalledOnce();
  });

  it('reports an abort by the caller as cancelled', async () => {
    const caller = new AbortController();
    const result = lookup(ICO, silent().deps, caller.signal);
    caller.abort();
    expect(await result).toEqual({ kind: 'cancelled' });
  });
});
