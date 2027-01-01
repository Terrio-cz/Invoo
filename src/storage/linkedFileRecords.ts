import type { SyncVector } from './syncVector';

/** Where a link stands among the versions of its file (syncVector.ts). */
export interface LinkVersion {
  /** Names this link in the vectors; random, and new whenever the data here stops being known to follow the base. */
  writer: string;
  /** The number of its last write; taken before the file gets it, so no number ever stands for two contents. */
  counter: number;
  /** The version of the file the base is. */
  seen: SyncVector;
}

/** A write given to the file whose outcome is not known yet: the reply may be lost although the file got it. */
export interface SentWrite {
  /** The browser storage holds the same id once its data holds what was sent (syncMarker.ts). */
  id: string;
  text: string;
}

/** The linked file as this browser remembers it. `H` is what names the file: a file handle or a file on Google Drive. */
export interface LinkedFileRecord<H> extends LinkVersion {
  /** New with every base; the browser storage holds the same id while the base belongs to its data (syncMarker.ts). */
  id: string;
  handle: H;
  name: string;
  /** The data the file and the browser last had in common, as text; null until they first agree. */
  base: string | null;
  /** When that was, ISO date and time. */
  savedAt: string | null;
  /**
   * One side was found without any data and the user has not chosen yet. It is remembered, because after the next
   * change that side no longer looks empty, and saving or loading it would answer for the user.
   */
  pending: boolean;
  /** Missing once the file is known to hold the last write, or to hold something else. */
  sent?: SentWrite | undefined;
}

/** The version the last load or conflict choice replaced. */
export interface ReplacedCopy {
  text: string;
  source: 'browser' | 'file';
  at: string;
}

/** Every method rejects with LinkedFileRecordsError when the browser refuses its storage. */
export interface LinkedFileRecords<H> {
  readLink(): Promise<LinkedFileRecord<H> | null>;
  /** Null forgets the link. */
  writeLink(record: LinkedFileRecord<H> | null): Promise<void>;
  readReplaced(): Promise<ReplacedCopy | null>;
  writeReplaced(copy: ReplacedCopy | null): Promise<void>;
}

export class LinkedFileRecordsError extends Error {
  constructor() {
    super('Prohlížeč si nedovolil soubor zapamatovat.');
  }
}

const DB_NAME = 'invoo';
const DB_VERSION = 1;
const STORE = 'linkedFile';

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new LinkedFileRecordsError());
    request.onblocked = () => reject(new LinkedFileRecordsError());
  });
}

function finished<T>(transaction: IDBTransaction, request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(new LinkedFileRecordsError());
  });
}

/** The records in IndexedDB: localStorage cannot hold a file handle, nor a second copy of the data. */
export function indexedDbRecords<H>(getFactory: () => IDBFactory): LinkedFileRecords<H> {
  async function run<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    try {
      const database = await openDatabase(getFactory());
      try {
        const transaction = database.transaction(STORE, mode);
        return await finished(transaction, use(transaction.objectStore(STORE)));
      } finally {
        database.close();
      }
    } catch {
      throw new LinkedFileRecordsError();
    }
  }

  async function read<T>(key: string): Promise<T | null> {
    const value = (await run('readonly', (store) => store.get(key) as IDBRequest<unknown>)) as T | undefined;
    return value ?? null;
  }

  async function write(key: string, value: unknown): Promise<void> {
    await run('readwrite', (store) => {
      const request: IDBRequest = value === null ? store.delete(key) : store.put(value, key);
      return request;
    });
  }

  return {
    readLink: () => read('current'),
    writeLink: (record) => write('current', record),
    readReplaced: () => read('replaced'),
    writeReplaced: (copy) => write('replaced', copy),
  };
}
