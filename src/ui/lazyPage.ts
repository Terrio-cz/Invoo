export interface LazyPageState<T> {
  module: T | null;
  /** The part of the app did not load: offline before the worker had it, or replaced by a newer version. */
  failed: boolean;
}

/**
 * A page whose code is not in the first load. It is fetched ahead and kept here, so a page already fetched is drawn at
 * once, with no empty frame in between.
 */
export class LazyPage<T> {
  private state: LazyPageState<T> = { module: null, failed: false };
  private loading: Promise<void> | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly load: () => Promise<T>;

  constructor(load: () => Promise<T>) {
    this.load = load;
  }

  readonly getState = (): LazyPageState<T> => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Null when the code is here. The promise never rejects: a failure is said by the state, and asked for again. */
  readonly fetch = (): Promise<void> | null => {
    if (this.state.module !== null) return null;
    this.loading ??= this.load().then(
      (module) => this.set({ module, failed: false }),
      () => {
        this.loading = null;
        this.set({ module: null, failed: true });
      },
    );
    return this.loading;
  };

  private set(state: LazyPageState<T>): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}
