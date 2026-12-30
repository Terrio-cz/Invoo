import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { downloadText } from '../storage/backupFile';
import {
  askFilePermission,
  fileAccessSupport,
  filePermission,
  pickExistingFile,
  pickNewFile,
  type FileAccessSupport,
} from '../storage/fileSystemAccess';
import { fileProblem, readLinkedFile, replaceLinkedFile } from '../storage/linkedFile';
import { indexedDbRecords } from '../storage/linkedFileRecords';
import type { LinkedFileSnapshot } from '../storage/linkedFileState';
import { LinkedFileSync } from '../storage/linkedFileSync';
import { webLockHolds } from '../storage/loadHolds';
import { syncMarker } from '../storage/syncMarker';
import { browserStorage } from './browserStorage';
import { todayIso } from './clock';
import { useToast } from './components/Toast';
import { versionFileName } from './linkedFileText';
import { useHashRoute } from './router';
import { useStore } from './StoreProvider';

type FileSync = LinkedFileSync<FileSystemFileHandle>;

interface LinkedFileContextValue extends LinkedFileSnapshot {
  support: FileAccessSupport;
  /** Null where a file cannot be linked. */
  sync: FileSync | null;
}

const LinkedFileContext = createContext<LinkedFileContextValue | null>(null);

const NOT_LINKED: LinkedFileSnapshot = { link: { kind: 'off' }, replaced: null };
const subscribeToNothing = () => () => {};
const LOCK = 'invoo.linkedFile';

/** Keeps the linked file and the data of the store the same while the app is open. */
export function LinkedFileProvider({ children }: { children: ReactNode }) {
  const { data, dispatch, latest, loaded, persistent, canWrite, lastWriteFailed, legacyBlocking, newer } = useStore();
  const toast = useToast();
  const editing = useHashRoute()?.name === 'upravit';
  const [support] = useState(() => fileAccessSupport(window));
  const [sync] = useState<FileSync | null>(() => {
    if (support !== 'ok') return null;
    return new LinkedFileSync<FileSystemFileHandle>({
      local: {
        read: () => {
          const store = latest();
          // Migrated Invokit data that did not fit is only in memory until something is stored under the data key.
          const onlyInMemory = loaded.legacyBlocking && store.storedText === null;
          return {
            data: store.data,
            stored: persistent && store.canWrite && !store.newer && !store.lastWriteFailed && !onlyInMemory,
          };
        },
        restore: (file) => dispatch({ type: 'backup/restore', data: file }).result === 'stored',
      },
      file: {
        permission: filePermission,
        ask: askFilePermission,
        pick: (kind) => (kind === 'new' ? pickNewFile() : pickExistingFile()),
        read: readLinkedFile,
        replace: replaceLinkedFile,
        problem: fileProblem,
      },
      records: indexedDbRecords(() => window.indexedDB),
      marker: syncMarker(browserStorage().storage),
      holds: webLockHolds(navigator.locks),
      lock: async (task) => navigator.locks.request(LOCK, task),
      now: () => new Date().toISOString(),
      newId: () => crypto.randomUUID(),
      recovered: loaded.recovered,
      download: (text, source) => downloadText(text, versionFileName(source, todayIso())),
      onLoaded: (name) => toast(`Načetl jsem novější data ze souboru ${name}.`, 'happy'),
    });
  });
  const snapshot = useSyncExternalStore(sync?.subscribe ?? subscribeToNothing, sync?.getState ?? (() => NOT_LINKED));

  // The editor keeps the invoice it was opened with, so newer data must not come under it. Declared before the
  // start: the first look at the file already has to know.
  useEffect(() => (editing ? sync?.holdLoad() : undefined), [editing, sync]);

  useEffect(() => sync?.start(), [sync]);

  useEffect(() => {
    sync?.localChanged();
  }, [sync, data, canWrite, lastWriteFailed, legacyBlocking, newer]);

  useEffect(() => {
    if (!sync) return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') sync.flush();
      else void sync.retry();
    };
    const onPageHide = () => sync.flush();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [sync]);

  return <LinkedFileContext.Provider value={{ support, sync, ...snapshot }}>{children}</LinkedFileContext.Provider>;
}

export function useLinkedFile(): LinkedFileContextValue {
  const file = useContext(LinkedFileContext);
  if (!file) throw new Error('useLinkedFile needs a LinkedFileProvider.');
  return file;
}

/** While `active`, a form holds unsaved changes of the current data, so newer data from the file waits. */
export function useLoadHold(active: boolean): void {
  const { sync } = useLinkedFile();
  useEffect(() => (active ? sync?.holdLoad() : undefined), [active, sync]);
}
