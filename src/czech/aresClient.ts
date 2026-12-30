import { isRecord, own } from '../storage/untrustedJson';
import { parseAresCompany, type AresCompany } from './aresCompany';
import { isValidIco } from './ico';

export type AresFailure =
  'invalidIco' | 'notFound' | 'offline' | 'timeout' | 'unavailable' | 'invalidResponse' | 'cancelled';

export type AresResult = { kind: 'found'; company: AresCompany } | { kind: AresFailure };

export interface AresDeps {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  isOnline: () => boolean;
}

const ARES_URL = 'https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/';
const TIMEOUT_MS = 10_000;
// A real answer has about 5 kB.
const MAX_BYTES = 256 * 1024;

const browserDeps: AresDeps = {
  fetch: (url, init) => fetch(url, init),
  isOnline: () => navigator.onLine,
};

/** The body, or null when it is over the limit. ARES sends no Content-Length, so the bytes are counted on arrival. */
async function readBody(response: Response, signal: AbortSignal): Promise<Uint8Array | null> {
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const cancel = () => void reader.cancel().catch(() => undefined);
  signal.addEventListener('abort', cancel, { once: true });
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.byteLength;
    if (size > MAX_BYTES) return null;
    chunks.push(next.value);
  }
  // A cancelled reader ends like a complete body.
  signal.throwIfAborted();
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

function parseJson(body: Uint8Array | null): unknown {
  if (!body) return undefined;
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
  } catch {
    return undefined;
  }
}

async function readResult(response: Response, ico: string, signal: AbortSignal): Promise<AresResult> {
  if (response.status === 404) {
    const json = parseJson(await readBody(response, signal));
    // Any other 404 means that the service moved, not that the company does not exist.
    return { kind: isRecord(json) && own(json, 'kod') === 'NENALEZENO' ? 'notFound' : 'unavailable' };
  }
  if (response.status !== 200) return { kind: 'unavailable' };
  const company = parseAresCompany(parseJson(await readBody(response, signal)), ico);
  return company ? { kind: 'found', company } : { kind: 'invalidResponse' };
}

/**
 * The only request Invoo sends off its origin. The IČO is checked here, so no caller can send anything else.
 * Every failure is a result; the promise never rejects.
 */
export async function fetchAresCompany(
  icoText: string,
  signal: AbortSignal,
  deps: AresDeps = browserDeps,
): Promise<AresResult> {
  const ico = icoText.replace(/\s/g, '');
  if (!isValidIco(ico)) return { kind: 'invalidIco' };
  if (signal.aborted) return { kind: 'cancelled' };

  const request = new AbortController();
  const cancel = () => request.abort();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    request.abort();
  }, TIMEOUT_MS);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const response = await deps.fetch(ARES_URL + ico, {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      redirect: 'error',
      signal: request.signal,
    });
    return await readResult(response, ico, request.signal);
  } catch {
    if (signal.aborted) return { kind: 'cancelled' };
    if (timedOut) return { kind: 'timeout' };
    return { kind: deps.isOnline() ? 'unavailable' : 'offline' };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
    // Ends the download of a body that is too large or not needed.
    request.abort();
  }
}
