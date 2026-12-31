import { vi } from 'vitest';
import type { AppData } from '../storage/appData';
import { loadAppData } from '../storage/appDataStorage';
import {
  changeAppStore,
  openAppStore,
  outcomeOf,
  storedState,
  syncAppStore,
  type AppStoreAction,
} from '../storage/appStore';
import { askFilePermission, filePermission } from '../storage/fileSystemAccess';
import { fileProblem, readLinkedFile, replaceLinkedFile } from '../storage/linkedFile';
import {
  LinkedFileRecordsError,
  type LinkedFileRecord,
  type LinkedFileRecords,
  type ReplacedCopy,
} from '../storage/linkedFileRecords';
import { LinkedFileSync } from '../storage/linkedFileSync';
import { linkTargetAccess, type LinkTarget } from '../storage/linkTarget';
import type { LoadHolds } from '../storage/loadHolds';
import type { DriveFile } from '../storage/driveFile';
import type { FileAccess } from '../storage/syncSteps';
import type { MemoryStorage } from '../storage/memoryStorage';
import type { VersionSource } from '../storage/syncChoice';
import { syncMarker } from '../storage/syncMarker';

let ids = 0;
/** Ids of the shape the app makes, each with another end as there, yet the same in every run. */
const nextId = () => {
  ids += 1;
  return `${String(ids).padStart(8, '0')}-0000-4000-8000-${String(ids).padStart(12, '0')}`;
};

/** A file on the disk as a browser hands it out; content null: deleted. Tests change it as another computer would. */
export class FakeFileHandle {
  readonly kind = 'file';
  permission: PermissionState = 'granted';
  /** What the user answers when asked for the permission. */
  answer: PermissionState = 'granted';
  /** Claims this size, as a huge file would. */
  size: number | null = null;
  /** Thrown by the next steps of the same name until cleared. */
  failRead: DOMException | null = null;
  failWrite: DOMException | null = null;
  /** Runs once, when new content has been written but not yet put in place. */
  duringWrite: (() => void) | null = null;
  /** How long writing takes, ms. */
  writeTime = 0;
  /** Reading never ends, as when the program of a cloud service cannot download the file. */
  stuck = false;
  textReads = 0;

  constructor(
    readonly name: string,
    public content: string | null = '',
  ) {}

  asHandle(): FileSystemFileHandle {
    return this as unknown as FileSystemFileHandle;
  }

  queryPermission(): Promise<PermissionState> {
    return Promise.resolve(this.permission);
  }

  requestPermission(): Promise<PermissionState> {
    this.permission = this.answer;
    return Promise.resolve(this.permission);
  }

  getFile() {
    if (this.stuck) return new Promise<never>(() => undefined);
    if (this.permission !== 'granted') return Promise.reject(new DOMException('', 'NotAllowedError'));
    if (this.failRead) return Promise.reject(this.failRead);
    const { content } = this;
    if (content === null) return Promise.reject(new DOMException('', 'NotFoundError'));
    const text = () => {
      this.textReads += 1;
      return Promise.resolve(content);
    };
    return Promise.resolve({ size: this.size ?? content.length, text });
  }

  createWritable() {
    let written = '';
    return Promise.resolve({
      write: async (text: string) => {
        if (this.writeTime > 0) await new Promise((resolve) => setTimeout(resolve, this.writeTime));
        const change = this.duringWrite;
        this.duringWrite = null;
        change?.();
        if (this.permission !== 'granted') throw new DOMException('', 'NotAllowedError');
        if (this.failWrite) throw this.failWrite;
        written = text;
      },
      close: () => {
        this.content = written;
        return Promise.resolve();
      },
      abort: () => Promise.resolve(),
    });
  }
}

/** The records of one browser profile, kept in memory and shared by its tabs. */
export class FakeRecords implements LinkedFileRecords<LinkTarget> {
  link: LinkedFileRecord<LinkTarget> | null = null;
  replaced: ReplacedCopy | null = null;
  /** Rejects everything, as a browser with IndexedDB refused does. */
  refused = false;
  refuseReplaced = false;
  /** Runs when a replaced version is being stored. */
  onReplaced: (() => void) | null = null;

  private done<T>(value: () => T, refused = this.refused): Promise<T> {
    return refused ? Promise.reject(new LinkedFileRecordsError()) : Promise.resolve(value());
  }

  readLink() {
    return this.done(() => this.link);
  }

  writeLink(record: LinkedFileRecord<LinkTarget> | null) {
    return this.done(() => {
      this.link = record;
    });
  }

  readReplaced() {
    return this.done(() => this.replaced);
  }

  writeReplaced(copy: ReplacedCopy | null) {
    return this.done(() => {
      this.onReplaced?.();
      this.replaced = copy;
    }, this.refused || this.refuseReplaced);
  }
}

/** What all tabs of one browser share: its storage, its records and the locks. */
export class FakeBrowser {
  readonly records = new FakeRecords();
  private queue: Promise<unknown> = Promise.resolve();
  private forms = 0;

  constructor(readonly storage: MemoryStorage) {}

  readonly lock = <T>(task: () => Promise<T>): Promise<T> => {
    const result = this.queue.then(task);
    this.queue = result.catch(() => undefined);
    return result;
  };

  /** The page is gone, and the browser takes back the lock it held. */
  releaseLock(): void {
    this.queue = Promise.resolve();
  }

  readonly holds: LoadHolds = {
    hold: () => {
      this.forms += 1;
      return () => {
        this.forms -= 1;
        return Promise.resolve();
      };
    },
    whileFree: (load) => (this.forms > 0 ? Promise.resolve(null) : load()),
  };
}

const disk = { permission: filePermission, read: readLinkedFile, replace: replaceLinkedFile, problem: fileProblem };

/** A tab of that browser: the real store on the shared storage, and the engine under test. */
export class FakeTab {
  readonly downloads: { text: string; source: VersionSource }[] = [];
  readonly loadedFrom: string[] = [];
  /** What the picker returns; null: the user closes it. */
  picks: FakeFileHandle | null = null;
  readonly sync: LinkedFileSync<LinkTarget>;
  private readonly storage: MemoryStorage;
  private store;
  private stop: (() => void) | null = null;

  /** `drive`: how this page reaches Google Drive, where a test needs it. */
  constructor(browser: FakeBrowser, drive: FileAccess<DriveFile> | null = null) {
    this.storage = browser.storage;
    const loaded = loadAppData(browser.storage);
    this.store = openAppStore(loaded);
    this.sync = new LinkedFileSync<LinkTarget>({
      local: {
        read: () => {
          this.store = syncAppStore(this.storage, this.store);
          return { data: this.store.data, state: storedState(this.storage, this.store) };
        },
        restore: (data) => this.dispatch({ type: 'backup/restore', data }) === 'stored',
      },
      file: {
        ...(drive ? linkTargetAccess(disk, drive) : (disk as FileAccess<LinkTarget>)),
        ask: (target) => askFilePermission(target as FileSystemFileHandle),
        pick: () => Promise.resolve(this.picks?.asHandle() ?? null),
      },
      records: browser.records,
      marker: syncMarker(browser.storage),
      holds: browser.holds,
      lock: browser.lock,
      now: () => new Date().toISOString(),
      newId: nextId,
      dataLost: loaded.recovered || loaded.nothingStored,
      download: (text, source) => this.downloads.push({ text, source }),
      onLoaded: (from) => this.loadedFrom.push(from),
    });
  }

  get data(): AppData {
    return this.store.data;
  }

  get state() {
    return this.sync.getState().link;
  }

  dispatch(action: AppStoreAction) {
    const change = changeAppStore(this.storage, this.store, action);
    this.store = change.store;
    return outcomeOf(change, true).result;
  }

  /** A change by the user, noticed by the engine as in the app. */
  change(action: AppStoreAction): void {
    this.dispatch(action);
    this.sync.localChanged();
  }

  /** Opens the page and lets the first look at the file finish. */
  async open(): Promise<this> {
    this.stop = this.sync.start();
    await passTime(0);
    return this;
  }

  close(): void {
    this.stop?.();
  }

  /** Links the file, including the second look at an unknown base. */
  async link(file: FakeFileHandle, kind: 'existing' | 'new' = 'existing'): Promise<void> {
    this.picks = file;
    await this.sync.link(kind);
    await passTime(1_000);
  }
}

/** Needs fake timers: moves the clock and finishes what the engine does meanwhile. */
export async function passTime(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}
