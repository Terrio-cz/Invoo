import { createContext, useContext, useEffect } from 'react';
import type { DriveConnection, DriveConnectionState } from '../storage/driveConnection';
import type { FileAccessSupport } from '../storage/fileSystemAccess';
import type { LinkedFileSnapshot } from '../storage/linkedFileState';
import type { LinkedFileSync } from '../storage/linkedFileSync';
import type { LinkTarget } from '../storage/linkTarget';

export type Sync = LinkedFileSync<LinkTarget>;

/** Google Drive as the page shows it. */
export interface DriveUi {
  connection: DriveConnection;
  state: DriveConnectionState;
  online: boolean;
}

export interface LinkedFileContextValue extends LinkedFileSnapshot {
  support: FileAccessSupport;
  /** Null where a file on the disk cannot be linked. */
  sync: Sync | null;
  /** Null where Google Drive cannot be connected. */
  drive: DriveUi | null;
  /** What keeps the data and the file the same, wherever that is; null where neither can be linked. */
  engine: Sync | null;
}

export const LinkedFileContext = createContext<LinkedFileContextValue | null>(null);

export function useLinkedFile(): LinkedFileContextValue {
  const file = useContext(LinkedFileContext);
  if (!file) throw new Error('useLinkedFile needs a LinkedFileProvider.');
  return file;
}

/**
 * While `active`, the page holds something of the user's that is saved nowhere yet: a form with changes, a question,
 * a choice. Newer data from the file waits, and so does anything that would open the page anew. A part of the page
 * shown without a provider holds nothing.
 */
export function useLoadHold(active: boolean): void {
  const engine = useContext(LinkedFileContext)?.engine;
  useEffect(() => (active ? engine?.holdLoad() : undefined), [active, engine]);
}
