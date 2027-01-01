import { createHash } from 'node:crypto';

const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

export interface FakeDriveFile {
  id: string;
  createdTime: string;
  name: string;
  owner: string;
  trashed: boolean;
  revision: number;
  content: string;
  /** Claims this size, as a huge file would. */
  size?: number;
}

export type DriveRequestKind = 'about' | 'list' | 'state' | 'content' | 'create' | 'open' | 'write' | 'google';

/** What a test makes of a request: an answer of its own, no connection, or one that breaks after the work is done. */
export type DriveFault = Response | 'offline' | 'replyLost' | null;

export const refusal = (status: number, reason: string) =>
  Response.json({ error: { code: status, errors: [{ domain: 'global', reason }] } }, { status });

const person = (id: string) => ({ permissionId: id, emailAddress: `${id}@example.test` });

/** Google as Invoo sees it: accounts, the access given to them, and the files Invoo made on their Drives. */
export class FakeDrive {
  readonly files: FakeDriveFile[] = [];
  readonly requests: { kind: DriveRequestKind; method: string; url: string; body: string }[] = [];
  /** Asked before every request is worked on; it may change the files as another computer would. */
  onRequest: ((kind: DriveRequestKind) => DriveFault | Promise<DriveFault>) | null = null;
  private readonly tokens = new Map<string, string>();
  private made = 0;

  /** The access Google gives to the account, for an hour. */
  issue(account: string): string {
    this.made += 1;
    const token = `secret-access-${this.made}-${account}`;
    this.tokens.set(token, account);
    return token;
  }

  /** The user removes Invoo in the Google account, or an hour passes at Google. */
  revokeAll(): void {
    this.tokens.clear();
  }

  addFile(owner: string, content: string, createdTime = new Date().toISOString()): FakeDriveFile {
    this.made += 1;
    const id = `file-${this.made}`;
    const file = { id, createdTime, name: 'Invoo', owner, trashed: false, revision: 1, content };
    this.files.push(file);
    return file;
  }

  /** The kinds of the requests that wrote something. */
  get writes(): DriveRequestKind[] {
    return this.requests.map(({ kind }) => kind).filter((kind) => kind === 'create' || kind === 'write');
  }

  readonly fetch = async (url: string, init: RequestInit): Promise<Response> => {
    const method = init.method ?? 'GET';
    const kind = kindOf(method, url);
    const body = init.body === undefined || init.body === null ? '' : await new Response(init.body).text();
    this.requests.push({ kind, method, url, body });
    // A request the page gave up ends there, however long the answer takes.
    const stopped = new Promise<never>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });
    stopped.catch(() => undefined);
    const fault = (await Promise.race([this.onRequest?.(kind), stopped])) ?? null;
    if (fault === 'offline') throw new TypeError('Failed to fetch');
    if (fault instanceof Response) return fault;
    const answer = this.answer(kind, url, init, body);
    if (fault === 'replyLost') throw new TypeError('Failed to fetch');
    return answer;
  };

  private answer(kind: DriveRequestKind, url: string, init: RequestInit, body: string): Response {
    if (kind === 'google') return new Response('{}');
    const bearer = (init.headers as Record<string, string>).Authorization?.replace('Bearer ', '') ?? '';
    const account = this.tokens.get(bearer);
    if (account === undefined) return refusal(401, 'authError');
    if (kind === 'about') return Response.json({ user: person(account) });
    if (kind === 'list') {
      const files = this.files.filter((file) => file.owner === account && !file.trashed);
      return Response.json({ files: files.map(({ id, createdTime }) => ({ id, createdTime })) });
    }
    if (kind === 'create')
      return Response.json(this.addFile(account, body.split('\r\n\r\n')[2]?.split('\r\n--')[0] ?? ''));
    const id = /files\/([\w-]+)/.exec(url)?.[1];
    const file = this.files.find((one) => one.id === id && one.owner === account);
    if (!file) return refusal(404, 'notFound');
    if (kind === 'open') return new Response('', { headers: { Location: `${UPLOAD}/${file.id}?upload_id=1` } });
    if (kind === 'content') return new Response(file.content);
    if (kind === 'write') {
      file.content = body;
      file.revision += 1;
    }
    return Response.json({
      id: file.id,
      createdTime: file.createdTime,
      trashed: file.trashed,
      size: String(file.size ?? new TextEncoder().encode(file.content).length),
      headRevisionId: `revision-${file.revision}`,
      md5Checksum: createHash('md5').update(file.content).digest('hex'),
    });
  }
}

function kindOf(method: string, url: string): DriveRequestKind {
  if (url.startsWith('https://accounts.google.com/')) return 'google';
  if (url.includes('/drive/v3/about')) return 'about';
  if (method === 'POST') return 'create';
  if (url.includes('uploadType=resumable')) return 'open';
  if (method === 'PATCH' || method === 'PUT') return 'write';
  if (url.includes('alt=media')) return 'content';
  return url.startsWith(`${FILES}?`) ? 'list' : 'state';
}
