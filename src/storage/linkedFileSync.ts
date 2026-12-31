import type { LinkedFileRecord } from './linkedFileRecords';
import type { LinkedFileSnapshot, LinkPlace, LinkState } from './linkedFileState';
import { applyChoice, openQuestion, type ChoiceOutcome, type VersionSource } from './syncChoice';
import { runCycle } from './syncCycle';
import { newLink, type FileAccess, type SyncDeps } from './syncSteps';

const DEBOUNCE_MS = 1_500;
// After the first failure, the second, and so on; the last one repeats.
const RETRY_MS = [30_000, 60_000, 120_000, 300_000];
const RECHECK_MS = 1_000;

/** How long to wait before asking again after that many failures in a row. */
export function retryDelay(failures: number): number {
  return RETRY_MS[Math.min(failures, RETRY_MS.length - 1)] ?? 0;
}

export type LinkKind = 'existing' | 'new';

export interface LinkedFileSyncDeps<H> extends SyncDeps<H> {
  file: FileAccess<H> & {
    /** Null when the user closed the picker. */
    pick(kind: LinkKind): Promise<H | null>;
    /** Asks the user; works only right after a click. */
    ask(handle: H): Promise<PermissionState>;
  };
  /** Runs one task at a time across all tabs. */
  lock: <T>(task: () => Promise<T>) => Promise<T>;
  /** The stored data was gone or could not be read, so this visit started without it. */
  dataLost: boolean;
  download: (text: string, source: VersionSource) => void;
  /** The data of the file replaced the data here without the user choosing it in a conflict. */
  onLoaded: (name: string) => void;
}

/** Problems that pass without the user, so the file is tried again. */
const PASSING: ReadonlySet<string> = new Set(['write', 'unreadable', 'offline', 'full']);

interface Linkable {
  name: string;
  kind: string;
  email?: string | null;
}

const placeOf = (handle: Linkable): { place: LinkPlace; email: string | null } => ({
  place: handle.kind === 'drive' ? 'drive' : 'file',
  email: handle.email ?? null,
});
const NOWHERE = { place: null, email: null, savedAt: null };

/**
 * Keeps the linked file and the browser data the same. The file may be on the disk or on Google Drive: the engine
 * only knows how to reach it (FileAccess). Every look at the file runs under one lock and starts from what
 * the file, the browser storage and the records hold at that moment, so tabs need no agreement and an interrupted run
 * is simply repeated. What it may do is decided by decideSync alone.
 */
export class LinkedFileSync<H extends Linkable> {
  private snapshot: LinkedFileSnapshot = {
    link: { kind: 'starting', name: null },
    ...NOWHERE,
    replaced: null,
  };
  private readonly listeners = new Set<() => void>();
  private active = false;
  private running: Promise<void> | null = null;
  private rerun = false;
  private resolving = false;
  private rechecking = false;
  private holding = 0;
  private createdId: string | null = null;
  private dataLost: boolean;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;

  constructor(private readonly deps: LinkedFileSyncDeps<H>) {
    this.dataLost = deps.dataLost;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getState = (): LinkedFileSnapshot => this.snapshot;

  /** Starts following the file; the returned function stops it, and it may be started again. */
  start(): () => void {
    this.active = true;
    // What is here now does not descend from the base, also after a reload: only a new agreement brings a new marker.
    if (this.dataLost) this.deps.marker.remove();
    this.dataLost = false;
    void this.run();
    return () => {
      this.active = false;
      clearTimeout(this.timer);
      this.timer = undefined;
    };
  }

  /** The data, or whether the browser storage holds it, has changed. */
  localChanged(): void {
    this.schedule(DEBOUNCE_MS);
  }

  /** Runs what is scheduled right away: the page may be closing. */
  flush(): void {
    if (this.timer !== undefined) void this.run();
  }

  /** Looks at the file now. */
  retry(): Promise<void> {
    return this.run();
  }

  /** A form opened on the current data: a load, also one the user chooses, waits until the returned function is called. */
  holdLoad(): () => void {
    this.holding += 1;
    const free = this.deps.holds.hold();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.holding -= 1;
      void free().then(() => {
        if (this.active) return this.run();
      });
    };
  }

  /** A form opened on the current data in this tab holds loads back. */
  isHeld(): boolean {
    return this.holding > 0;
  }

  /** Links a file the user picks. `failed`: the picker could not be opened. */
  async link(kind: LinkKind): Promise<'linked' | 'cancelled' | 'failed'> {
    let handle: H | null;
    try {
      handle = await this.deps.file.pick(kind);
    } catch {
      return 'failed';
    }
    if (handle === null) return 'cancelled';
    // Refused or not possible any more: the cycle finds out and the state offers to ask again.
    await this.deps.file.ask(handle).catch(() => undefined);
    await this.connect(handle, kind === 'new');
    return 'linked';
  }

  /**
   * Links this file, in place of any linked before; `created`: it was made for this link, so it may be empty.
   * `wanted`: asked when the link's turn comes; false, also as the result, when it is not to be linked any more.
   */
  async connect(handle: H, created: boolean, wanted: () => boolean = () => true): Promise<boolean> {
    const record = newLink(handle, this.deps.newId);
    const remembered = await this.deps.lock(async () => {
      if (!wanted()) return null;
      try {
        await this.deps.records.writeLink(record);
      } catch {
        this.show({ kind: 'unavailable', linked: this.deps.marker.read() !== null });
        return false;
      }
      this.deps.marker.remove();
      this.createdId = created ? record.id : null;
      this.failures = 0;
      this.publish({
        ...this.snapshot,
        link: { kind: 'starting', name: record.name },
        ...placeOf(handle),
        savedAt: null,
      });
      return true;
    });
    if (remembered) await this.run();
    return remembered !== null;
  }

  /** The file linked now; null when none is, or the browser does not say. */
  async linked(): Promise<H | null> {
    const record = await this.deps.records.readLink().catch(() => null);
    return record?.handle ?? null;
  }

  /** Asks for the permission again; call it from a click. */
  async allow(): Promise<void> {
    try {
      const record = await this.deps.records.readLink();
      if (record) await this.deps.file.ask(record.handle);
    } catch {
      // The cycle shows what is wrong.
    }
    await this.run();
  }

  /** The user's choice between both versions, or to overwrite a file without readable data (`browser`). */
  async resolve(choice: VersionSource): Promise<ChoiceOutcome | null> {
    const shown = openQuestion(this.snapshot.link);
    if (shown === null || this.resolving) return null;
    this.resolving = true;
    try {
      const outcome = await this.deps.lock(async () => {
        const done = await applyChoice(this.deps, {
          shown,
          choice,
          held: () => this.holding > 0,
          download: this.deps.download,
        });
        await this.settle(done.link);
        return done.outcome;
      });
      // Also after a choice that was applied: the file may have moved on while its version was being written back.
      if (outcome.result !== 'held') await this.run();
      return outcome;
    } finally {
      this.resolving = false;
    }
  }

  /**
   * Forgets the file; the file and the data here both stay. `only`: whether the file linked by the time its turn comes
   * is still the one to forget. False when the browser refused.
   */
  unlink(only: (handle: H) => boolean = () => true): Promise<boolean> {
    return this.deps.lock(async () => {
      try {
        const record = await this.deps.records.readLink();
        if (record && !only(record.handle)) return true;
        await this.deps.records.writeLink(null);
      } catch {
        this.show({ kind: 'unavailable', linked: true });
        return false;
      }
      this.deps.marker.remove();
      this.publish({ ...this.snapshot, link: { kind: 'off' }, ...NOWHERE });
      return true;
    });
  }

  /** Offers the kept version as a file; false when it is gone. */
  async downloadReplaced(): Promise<boolean> {
    const copy = await this.deps.records.readReplaced().catch(() => null);
    if (copy) this.deps.download(copy.text, copy.source);
    return copy !== null;
  }

  /** Removes the kept version; false when the browser refused. */
  async dropReplaced(): Promise<boolean> {
    try {
      await this.deps.records.writeReplaced(null);
    } catch {
      return false;
    }
    this.publish({ ...this.snapshot, replaced: null });
    return true;
  }

  /** Ends when the file was looked at after this call, also when a look was already under way. */
  private run(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.running) this.rerun = true;
    else this.running = this.lookUntilDone().finally(() => (this.running = null));
    return this.running;
  }

  private async lookUntilDone(): Promise<void> {
    try {
      do {
        this.rerun = false;
        await this.deps.lock(() => this.cycle());
      } while (this.rerun && this.active);
    } catch {
      // The browser refuses the lock to a page that is going away; the next visit does the same work.
    }
  }

  private async cycle(): Promise<void> {
    const { link, loaded, baseKnown } = await runCycle(this.deps, {
      createdId: this.createdId,
      held: () => this.holding > 0,
      onSaving: (name) => this.show({ kind: 'saving', name }),
    });
    // The storage and the records may differ only because what another tab has just stored is not visible here yet.
    const doubtful = link.kind === 'forgotten' || (link.kind === 'conflict' && !baseKnown);
    if (doubtful && !this.rechecking && this.snapshot.link.kind !== link.kind) {
      this.rechecking = true;
      this.schedule(RECHECK_MS);
      return;
    }
    this.rechecking = false;
    await this.settle(link);
    if (loaded && link.kind === 'saved') this.deps.onLoaded(link.name);
  }

  /** Shows the state a cycle or a choice ended in, with the version it may have left behind. */
  private async settle(link: LinkState): Promise<void> {
    const { records } = this.deps;
    const copy = await records.readReplaced().catch(() => null);
    this.publish({ link, ...(await this.linkedPlace()), replaced: copy && { source: copy.source, at: copy.at } });
    if (link.kind === 'problem' && PASSING.has(link.problem)) {
      this.schedule(retryDelay(this.failures));
      this.failures += 1;
      return;
    }
    this.failures = 0;
    // A tab holding the load back may be closed, and then nothing here is told.
    if (link.kind === 'waiting' && this.holding === 0) this.schedule(retryDelay(0));
  }

  /** Where the linked file is, and when it last held the data here; as shown before when the browser does not say. */
  private async linkedPlace(): Promise<Pick<LinkedFileSnapshot, 'place' | 'email' | 'savedAt'>> {
    let record: LinkedFileRecord<H> | null;
    try {
      record = await this.deps.records.readLink();
    } catch {
      const { place, email, savedAt } = this.snapshot;
      return { place, email, savedAt };
    }
    return record ? { ...placeOf(record.handle), savedAt: record.savedAt } : NOWHERE;
  }

  private schedule(delay: number): void {
    if (!this.active) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), delay);
  }

  private show(link: LinkState): void {
    this.publish({ ...this.snapshot, link });
  }

  private publish(snapshot: LinkedFileSnapshot): void {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }
}
