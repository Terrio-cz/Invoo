import { LIMITS } from '../domain/limits';
import type { DriveAccount } from './driveAccess';
import type { FileProblem } from './linkedFile';
import { readLimitedBody } from './limitedBody';
import { isRecord, own } from './untrustedJson';

/** Its text names only the reason: what Google answers, and the access, stay out of it. */
export class DriveError extends Error {
  constructor(readonly reason: FileProblem) {
    super(`Google Drive: ${reason}`);
  }
}

/** Where the access to Google Drive comes from; how the user signs in is nothing the file needs to know. */
export interface DriveTokenSource {
  /** Null when the sign-in to that account is over. */
  tokenFor(accountId: string): string | null;
  /** Google refused this one. */
  drop(token: string): void;
}

export interface DriveApiDeps {
  tokens: DriveTokenSource;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  isOnline: () => boolean;
}

/** A file Invoo made on the Drive. */
export interface DriveEntry {
  id: string;
  /** RFC 3339 in UTC, so the text sorts by time. */
  createdTime: string;
}

export interface DriveFileState extends DriveEntry {
  size: number;
  /** Changes with every new content; null when Google does not say. */
  version: string | null;
}

export const DRIVE_FILE_NAME = 'Invoo – data faktur.json';
const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const ABOUT = 'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,permissionId)';
// Found by a mark only Invoo sees, so the user may rename and move the file. A file shared by somebody else is theirs.
const OURS = "appProperties has { key='invoo' and value='data' } and trashed=false and 'me' in owners";
const JSON_TYPE = 'application/json; charset=UTF-8';
const READ_MS = 30_000;
const WRITE_MS = 60_000;
// The slowest connection worth waiting for, 32 kB/s: a transfer cut short starts from the beginning.
const BYTES_PER_MS = 32;
const REPLY_BYTES = 256 * 1024;
// Above it Google wants an upload in two steps.
const SIMPLE_UPLOAD_BYTES = 5 * 1024 * 1024;
const FILE_ID = /^[\w-]{1,200}$/;
// A content is read again unless both say that it is the same.
const VERSION_FIELDS = 'headRevisionId,md5Checksum';
const FULL = new Set(['storageQuotaExceeded', 'teamDriveFileLimitExceeded']);

interface Reply {
  status: number;
  headers: Headers;
  /** Null: over the limit. */
  body: Uint8Array | null;
}

function parse(body: Uint8Array | null): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body ?? undefined));
  } catch {
    return null;
  }
}

const text = (value: unknown, key: string): string | null => {
  const found = isRecord(value) ? own(value, key) : null;
  return typeof found === 'string' && found.length <= 300 ? found : null;
};

function reasonOf(body: unknown): string | null {
  const error = isRecord(body) ? own(body, 'error') : null;
  const errors: unknown = isRecord(error) ? own(error, 'errors') : null;
  return Array.isArray(errors) ? text(errors[0], 'reason') : null;
}

function problemOf({ status, body }: Reply): FileProblem {
  if (status === 404) return 'missing';
  if (status !== 403) return 'failed';
  const reason = reasonOf(parse(body));
  if (reason !== null && FULL.has(reason)) return 'full';
  // The file is there, but Google no longer counts it as one of Invoo's.
  return reason === 'appNotAuthorizedToFile' ? 'missing' : 'failed';
}

function readEntry(value: unknown): DriveEntry {
  const [id, createdTime] = [text(value, 'id'), text(value, 'createdTime')];
  if (id === null || !FILE_ID.test(id) || createdTime === null) throw new DriveError('failed');
  return { id, createdTime };
}

function readVersion(value: unknown): string | null {
  const [revision, checksum] = [text(value, 'headRevisionId'), text(value, 'md5Checksum')];
  return revision !== null && checksum !== null ? `${revision} ${checksum}` : null;
}

const timeFor = (bytes: number, least: number): number => Math.max(least, bytes / BYTES_PER_MS);

/** Two files made in the same moment are told apart by their id, the same way in every browser. */
export function isOlder(one: DriveEntry, other: DriveEntry): boolean {
  if (one.createdTime !== other.createdTime) return one.createdTime < other.createdTime;
  return one.id < other.id;
}

/** The few requests Invoo sends to Google Drive. Every reply is untrusted input; every failure is a DriveError. */
export class DriveApi {
  private readonly underWay = new Set<AbortController>();

  constructor(private readonly deps: DriveApiDeps) {}

  /** Ends every request under way as one that failed: the user has disconnected, and nothing more is to be sent. */
  stop(): void {
    for (const request of this.underWay) request.abort();
  }

  /** Whose this access is. */
  async account(token: string): Promise<DriveAccount> {
    const reply = parse((await this.request(token, ABOUT, {})).body);
    const user = isRecord(reply) ? own(reply, 'user') : null;
    const email = text(user, 'emailAddress');
    const id = text(user, 'permissionId') ?? email;
    if (id === null) throw new DriveError('failed');
    return { id, email };
  }

  /** The files Invoo made there and nobody deleted, the oldest first. */
  async list(accountId: string): Promise<DriveEntry[]> {
    const query = new URLSearchParams({ q: OURS, orderBy: 'createdTime', fields: 'files(id,createdTime)' });
    const reply = parse((await this.send(accountId, `${FILES}?${query}`, {})).body);
    const files = isRecord(reply) ? own(reply, 'files') : null;
    if (!Array.isArray(files)) throw new DriveError('failed');
    return files.map(readEntry).sort((a, b) => (isOlder(a, b) ? -1 : 1));
  }

  /** Makes the file with its content at once, so that no empty one is ever left behind. */
  async create(accountId: string, content: string): Promise<DriveEntry> {
    const about = { name: DRIVE_FILE_NAME, mimeType: 'application/json', appProperties: { invoo: 'data' } };
    const edge = `invoo-${crypto.randomUUID()}`;
    const part = (body: string) => `--${edge}\r\nContent-Type: ${JSON_TYPE}\r\n\r\n${body}\r\n`;
    const body = new Blob([part(JSON.stringify(about)), part(content), `--${edge}--`]);
    const reply = await this.send(
      accountId,
      `${UPLOAD}?uploadType=multipart&fields=id,createdTime`,
      { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${edge}` }, body },
      timeFor(body.size, WRITE_MS),
    );
    return readEntry(parse(reply.body));
  }

  /** Null when the file is deleted, also when it is only in the trash. */
  async state(accountId: string, fileId: string): Promise<DriveFileState | null> {
    let reply: unknown;
    try {
      const fields = `fields=id,createdTime,trashed,size,${VERSION_FIELDS}`;
      reply = parse((await this.send(accountId, `${FILES}/${fileId}?${fields}`, {})).body);
    } catch (error) {
      if (error instanceof DriveError && error.reason === 'missing') return null;
      throw error;
    }
    const entry = readEntry(reply);
    if (isRecord(reply) && own(reply, 'trashed') === true) return null;
    return { ...entry, size: Number(text(reply, 'size') ?? 0), version: readVersion(reply) };
  }

  /** The content of about `size` bytes; null when it is over the size limit. */
  async content(accountId: string, fileId: string, size: number): Promise<string | null> {
    const limit = timeFor(size, READ_MS);
    const { body } = await this.send(accountId, `${FILES}/${fileId}?alt=media`, {}, limit, LIMITS.fileBytes);
    return body && new TextDecoder().decode(body);
  }

  /** Replaces the content, whatever it is by now; the result is the version it became, when Google says. */
  async replace(accountId: string, fileId: string, content: string): Promise<string | null> {
    const body = new Blob([content], { type: JSON_TYPE });
    const session = body.size > SIMPLE_UPLOAD_BYTES ? await this.openUpload(accountId, fileId) : null;
    const headers = { 'Content-Type': JSON_TYPE };
    const limit = timeFor(body.size, WRITE_MS);
    const reply = session
      ? await this.send(accountId, session, { method: 'PUT', headers, body }, limit)
      : await this.send(
          accountId,
          `${UPLOAD}/${fileId}?uploadType=media&fields=${VERSION_FIELDS}`,
          { method: 'PATCH', headers, body },
          limit,
        );
    return readVersion(parse(reply.body));
  }

  /** Where to send a large content; null when Google does not say, and then it is sent as a small one. */
  private async openUpload(accountId: string, fileId: string): Promise<string | null> {
    const url = `${UPLOAD}/${fileId}?uploadType=resumable&fields=${VERSION_FIELDS}`;
    const init = { method: 'PATCH', headers: { 'Content-Type': JSON_TYPE }, body: '{}' };
    const location = (await this.send(accountId, url, init)).headers.get('Location');
    return location?.startsWith(`${UPLOAD}/`) || location?.startsWith(`${UPLOAD}?`) ? location : null;
  }

  private send(accountId: string, url: string, init: RequestInit, limit?: number, maxBytes?: number): Promise<Reply> {
    const token = this.deps.tokens.tokenFor(accountId);
    return token === null
      ? Promise.reject(new DriveError('permission'))
      : this.request(token, url, init, limit, maxBytes);
  }

  private async request(
    token: string,
    url: string,
    init: RequestInit,
    limit = READ_MS,
    maxBytes = REPLY_BYTES,
  ): Promise<Reply> {
    const reply = await this.exchange(token, url, init, limit, maxBytes);
    if (reply.status >= 200 && reply.status < 300) return reply;
    if (reply.status !== 401) throw new DriveError(problemOf(reply));
    this.deps.tokens.drop(token);
    throw new DriveError('permission');
  }

  private async exchange(
    token: string,
    url: string,
    init: RequestInit,
    limit: number,
    maxBytes: number,
  ): Promise<Reply> {
    const request = new AbortController();
    this.underWay.add(request);
    const timer = setTimeout(() => request.abort(), limit);
    try {
      const response = await this.deps.fetch(url, {
        ...init,
        headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${token}` },
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: request.signal,
      });
      const { status, headers } = response;
      return { status, headers, body: await readLimitedBody(response, maxBytes, request.signal) };
    } catch {
      throw new DriveError(this.deps.isOnline() ? 'failed' : 'offline');
    } finally {
      clearTimeout(timer);
      this.underWay.delete(request);
      request.abort();
    }
  }
}
