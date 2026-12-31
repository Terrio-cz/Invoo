import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { downloadText } from '../storage/backupFile';
import { DriveConnection, type ConnectOutcome, type DriveConnectionState } from '../storage/driveConnection';
import { DRIVE_RENEWAL_KEY } from '../storage/automaticSignIn';
import { DRIVE_ACCESS_KEY } from '../storage/driveAccess';
import { driveFileAccess } from '../storage/driveFile';
import type { SignInReturn } from '../storage/driveSignIn';
import {
  askFilePermission,
  fileAccessSupport,
  filePermission,
  pickExistingFile,
  pickNewFile,
} from '../storage/fileSystemAccess';
import { storedState, type AppStore } from '../storage/appStore';
import { fileProblem, readLinkedFile, replaceLinkedFile } from '../storage/linkedFile';
import { indexedDbRecords } from '../storage/linkedFileRecords';
import type { LinkedFileSnapshot } from '../storage/linkedFileState';
import { LinkedFileSync } from '../storage/linkedFileSync';
import { linkTargetAccess, type LinkTarget } from '../storage/linkTarget';
import { webLockHolds } from '../storage/loadHolds';
import type { VersionSource } from '../storage/syncChoice';
import { syncMarker } from '../storage/syncMarker';
import { browserStorage } from './browserStorage';
import { todayIso } from './clock';
import { DriveLeaving } from './components/DriveLeaving';
import { useToast } from './components/Toast';
import { mayLeavePage } from './driveLeave';
import { closeDriveOffer } from './driveOfferClosed';
import { driveServices } from './driveServices';
import { connectText, DRIVE_LOADED, driveVersionFileName } from './driveText';
import { versionFileName } from './linkedFileText';
import { LinkedFileContext, type LinkedFileContextValue, type Sync } from './linkedFileContext';
import { useHashRoute } from './router';
import { useStore } from './StoreProvider';

const NOT_LINKED: LinkedFileSnapshot = {
  link: { kind: 'off' },
  place: null,
  email: null,
  savedAt: null,
  replaced: null,
};
const NOT_CONNECTED: DriveConnectionState = { phase: 'idle', needsUser: false, other: null };
const subscribeToNothing = () => () => {};
const LOCK = 'invoo.linkedFile';

const subscribeToOnline = (onChange: () => void) => {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
};

interface EngineDeps {
  /** The store as the browser storage has it now. */
  latest: () => AppStore;
  persistent: boolean;
  dispatch: ReturnType<typeof useStore>['dispatch'];
  dataLost: boolean;
  toast: ReturnType<typeof useToast>;
}

function makeEngine({ latest, persistent, dispatch, dataLost, toast }: EngineDeps): Sync {
  const { api, access } = driveServices();
  const { storage } = browserStorage();
  const disk = {
    permission: filePermission,
    read: readLinkedFile,
    replace: replaceLinkedFile,
    problem: fileProblem,
  };
  const onDrive = () => sync.getState().place === 'drive';
  const fileName = (source: VersionSource) =>
    onDrive() ? driveVersionFileName(source, todayIso()) : versionFileName(source, todayIso());
  const sync: Sync = new LinkedFileSync<LinkTarget>({
    local: {
      read: () => {
        const store = latest();
        return { data: store.data, state: persistent ? storedState(storage, store) : 'unsaved' };
      },
      restore: (file) => dispatch({ type: 'backup/restore', data: file }).result === 'stored',
    },
    file: {
      ...linkTargetAccess(disk, driveFileAccess(api, access)),
      ask: (target) => (target.kind === 'drive' ? Promise.resolve('granted') : askFilePermission(target)),
      pick: (kind) => (kind === 'new' ? pickNewFile() : pickExistingFile()),
    },
    records: indexedDbRecords(() => window.indexedDB),
    marker: syncMarker(storage),
    holds: webLockHolds(navigator.locks),
    lock: async (task) => navigator.locks.request(LOCK, task),
    now: () => new Date().toISOString(),
    newId: () => crypto.randomUUID(),
    dataLost,
    download: (text, source) => downloadText(text, fileName(source)),
    onLoaded: (name) => toast(onDrive() ? DRIVE_LOADED : `Načetl jsem novější data ze souboru ${name}.`, 'happy'),
  });
  return sync;
}

interface LinkedFileProviderProps {
  /** What Google sent the browser back with, when that is how the page was opened. */
  returned: SignInReturn | null;
  children: ReactNode;
}

/** Keeps the linked file, on the disk or on Google Drive, and the data of the store the same while the app is open. */
export function LinkedFileProvider({ returned, children }: LinkedFileProviderProps) {
  const { data, dispatch, latest, loaded, persistent, canWrite, lastWriteFailed, legacyBlocking, newer } = useStore();
  const toast = useToast();
  const route = useHashRoute();
  const editing = route?.name === 'upravit';
  const [support] = useState(() => fileAccessSupport(window));
  const [engine] = useState<Sync | null>(() => {
    if (support !== 'ok' && !driveServices().offered) return null;
    return makeEngine({ latest, persistent, dispatch, dataLost: loaded.recovered || loaded.nothingStored, toast });
  });
  const [connection] = useState<DriveConnection | null>(() => {
    const { offered, ...services } = driveServices();
    if (!offered || !engine) return null;
    const made: DriveConnection = new DriveConnection({
      ...services,
      sync: engine,
      isOnline: () => navigator.onLine,
      isStored: () => storedState(browserStorage().storage, latest()) === 'stored',
      page: window,
      onReturned: (outcome: ConnectOutcome) => {
        const text = connectText(outcome, { ...engine.getState(), state: made.getState() });
        if (text !== null) toast(text, outcome === 'connected' ? 'happy' : 'watch');
      },
    });
    return made;
  });
  const snapshot = useSyncExternalStore(
    engine?.subscribe ?? subscribeToNothing,
    engine?.getState ?? (() => NOT_LINKED),
  );
  const state = useSyncExternalStore(
    connection?.subscribe ?? subscribeToNothing,
    connection?.getState ?? (() => NOT_CONNECTED),
  );
  const online = useSyncExternalStore(subscribeToOnline, () => navigator.onLine);

  // The editor keeps the invoice it was opened with, so newer data must not come under it. Declared before the
  // start: the first look at the file already has to know.
  useEffect(() => (editing ? engine?.holdLoad() : undefined), [editing, engine]);

  useEffect(() => engine?.start(), [engine]);

  useEffect(() => {
    void connection?.start(returned);
  }, [connection, returned]);

  useEffect(() => {
    engine?.localChanged();
  }, [engine, data, canWrite, lastWriteFailed, legacyBlocking, newer]);

  const printing = useRef(false);
  useEffect(() => {
    const before = () => (printing.current = true);
    const after = () => (printing.current = false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);

  const look = useCallback(
    (mayLeave: boolean) => {
      if (!connection || !engine) return;
      const isSafe = () =>
        mayLeave &&
        mayLeavePage({
          hash: window.location.hash,
          visible: document.visibilityState === 'visible',
          printing: printing.current,
          held: engine.isHeld(),
          // A field for picking a file holds nothing the user typed.
          typing: document.activeElement?.matches('input:not([type=file]), select, textarea') ?? false,
          link: engine.getState().link.kind,
          stored: storedState(browserStorage().storage, latest()) === 'stored',
        });
      void connection.look(isSafe, window.location.hash);
    },
    [connection, engine, latest],
  );

  const page = route === null ? '' : 'id' in route ? `${route.name}-${route.id}` : route.name;
  useEffect(() => look(true), [look, page]);

  // The access has just ended: whether the user has to help is said right away, but the page stays.
  const { kind } = snapshot.link;
  useEffect(() => {
    if (kind === 'permission') look(false);
  }, [look, kind]);

  useEffect(() => {
    if (!engine) return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        engine.flush();
        return;
      }
      void engine.retry();
      look(true);
    };
    const onPageHide = () => engine.flush();
    const onOnline = () => {
      void engine.retry();
      look(false);
    };
    // Another tab got the access, or gave it up.
    const onStorage = (event: StorageEvent) => {
      // Disconnected there: what this tab is sending must not keep that one waiting.
      if (event.key === DRIVE_RENEWAL_KEY && event.newValue === null) driveServices().api.stop();
      if (event.key !== DRIVE_ACCESS_KEY) return;
      void engine.retry();
      look(false);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('online', onOnline);
    window.addEventListener('storage', onStorage);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('storage', onStorage);
    };
  }, [connection, engine, look]);

  // Whoever has connected it knows about it, and is not offered it again after disconnecting.
  const { place } = snapshot;
  useEffect(() => {
    if (place === 'drive') closeDriveOffer(browserStorage().storage);
  }, [place]);

  const leaving = state.phase === 'leaving' || state.phase === 'renewing';
  const value: LinkedFileContextValue = {
    support,
    sync: support === 'ok' ? engine : null,
    engine,
    drive: connection && { connection, state, online },
    ...snapshot,
  };
  return (
    <LinkedFileContext.Provider value={value}>
      {leaving ? <DriveLeaving connecting={state.phase === 'leaving'} /> : children}
    </LinkedFileContext.Provider>
  );
}
