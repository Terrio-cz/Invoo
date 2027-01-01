import { LIMITS } from '../domain/limits';
import { emptyAppData } from './appData';
import { backupText } from './backupFile';
import type { DriveAccount } from './driveAccess';
import {
  DRIVE_FILE_NAME,
  DriveError,
  isOlder,
  type DriveApi,
  type DriveEntry,
  type DriveFileState,
  type DriveTokenSource,
} from './driveApi';
import { remoteContent } from './linkedFile';
import type { FileAccess } from './syncSteps';

/** The file with the data on the user's Google Drive, as the link remembers it. */
export interface DriveFile {
  kind: 'drive';
  name: string;
  fileId: string;
  accountId: string;
  /** To tell the user which account it is. */
  email: string | null;
}

/** The file of that account: the oldest one Invoo made there, or a new one without any data yet. */
export async function openDriveFile(api: DriveApi, account: DriveAccount): Promise<DriveFile> {
  const { id: accountId, email } = account;
  const [found] = await api.list(accountId);
  const { id: fileId } = found ?? (await makeFile(api, accountId));
  return { kind: 'drive', name: DRIVE_FILE_NAME, fileId, accountId, email };
}

async function makeFile(api: DriveApi, accountId: string): Promise<DriveEntry> {
  try {
    return await api.create(accountId, backupText(emptyAppData()));
  } catch (error) {
    // It may have been made although the reply was lost.
    const [found] = error instanceof DriveError && error.reason === 'failed' ? await api.list(accountId) : [];
    if (found) return found;
    throw error;
  }
}

/** Reaches the file on Google Drive for the engine. Unlike with a file on the disk, a failed read is an error. */
export function driveFileAccess(api: DriveApi, tokens: DriveTokenSource): FileAccess<DriveFile> {
  /** The content of the last version read or written. */
  let known: { fileId: string; version: string; text: string } | null = null;
  /** The file this page already compared with the others. */
  let settled: string | null = null;

  async function contentAt(file: DriveFile, { version, size }: DriveFileState): Promise<string | null> {
    const { accountId, fileId } = file;
    if (known !== null && known.fileId === fileId && known.version === version) return known.text;
    const text = await api.content(accountId, fileId, size);
    known = text !== null && version !== null ? { fileId, version, text } : null;
    return text;
  }

  return {
    permission: ({ accountId }) => Promise.resolve(tokens.tokenFor(accountId) === null ? 'prompt' : 'granted'),
    problem: (error) => (error instanceof DriveError ? error.reason : 'failed'),

    async read(file) {
      const state = await api.state(file.accountId, file.fileId);
      if (state === null) {
        settled = null;
        return { kind: 'missing' };
      }
      const text = state.size > LIMITS.fileBytes ? null : await contentAt(file, state);
      return text === null ? { kind: 'tooLarge' } : remoteContent(text);
    },

    /**
     * Google offers no write on a condition, so a change made between the check and the write is overwritten. The
     * vector in the file then lacks that change, and the browser that made it asks (syncVector.ts).
     */
    async replace(file, text, expected) {
      const { accountId, fileId } = file;
      const state = await api.state(accountId, fileId);
      if (state === null) throw new DriveError('missing');
      if ((await contentAt(file, state)) !== expected) return 'changed';
      known = null;
      const version = await api.replace(accountId, fileId, text);
      known = version === null ? null : { fileId, version, text };
      return 'written';
    },

    /**
     * Two browsers connected in the same moment make a file each. All of them settle on the oldest one; the others
     * are left as they are. Looked at once per page, and again when the file is gone.
     */
    async follow(file) {
      const { accountId, fileId } = file;
      if (settled === fileId) return file;
      const entries = await api.list(accountId);
      const linked = entries.find(({ id }) => id === fileId) ?? (await api.state(accountId, fileId));
      const [oldest] = entries;
      const target = oldest && (linked === null || isOlder(oldest, linked)) ? { ...file, fileId: oldest.id } : file;
      settled = target.fileId;
      return target;
    },
  };
}
