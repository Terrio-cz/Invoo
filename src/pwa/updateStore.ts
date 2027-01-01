export type UpdateState = 'idle' | 'ready';

export interface WorkerLike {
  state: string;
  postMessage(message: unknown): void;
  addEventListener(type: 'statechange', listener: () => void): void;
}

export interface RegistrationLike {
  waiting: WorkerLike | null;
  installing: WorkerLike | null;
  addEventListener(type: 'updatefound', listener: () => void): void;
  update(): Promise<unknown>;
}

export interface ContainerLike {
  controller: unknown;
  register(url: string, options: { updateViaCache: 'none' }): Promise<RegistrationLike>;
  addEventListener(type: 'controllerchange', listener: () => void): void;
}

export interface WindowLike {
  isLoaded(): boolean;
  isVisible(): boolean;
  addEventListener(type: 'load' | 'visibilitychange', listener: () => void): void;
}

export interface UpdateStoreOptions {
  container: ContainerLike | null;
  windowLike: WindowLike;
  now: () => number;
  reload: () => void;
  scriptUrl?: string;
}

export interface UpdateStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): UpdateState;
  apply(): void;
  dismiss(): void;
  /**
   * Looks for a newer version, waits until it is installed and opens it. `none`: there is none, or it could not be
   * reached, and a reload would bring this one again. `held`: `mayOpen` said no right before the page was to be opened
   * anew, as the looking and the installing take a while and the user may have begun to type meanwhile.
   */
  openNewest(mayOpen: () => boolean): Promise<NewestVersion>;
}

export type NewestVersion = 'opened' | 'none' | 'held';

// Hash routing means the page never navigates, so the browser's own update check would rarely run.
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

export function createUpdateStore(options: UpdateStoreOptions): UpdateStore {
  const { container, windowLike, now, reload, scriptUrl = './sw.js' } = options;
  const listeners = new Set<() => void>();
  let state: UpdateState = 'idle';
  let registration: RegistrationLike | null = null;
  let applying = false;
  let reloaded = false;
  // Another tab took the new version, so a reload opens it.
  let replaced = false;
  let lastCheck = now();

  function setState(next: UpdateState): void {
    if (next === state) return;
    state = next;
    listeners.forEach((listener) => listener());
  }

  function reloadOnce(): void {
    if (reloaded) return;
    reloaded = true;
    reload();
  }

  function watch(worker: WorkerLike | null): void {
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && container?.controller) setState('ready');
    });
  }

  function register(): void {
    if (!container) return;
    container
      .register(scriptUrl, { updateViaCache: 'none' })
      .then((found) => {
        registration = found;
        lastCheck = now();
        if (found.waiting && container.controller) setState('ready');
        found.addEventListener('updatefound', () => watch(found.installing));
        // The browser may have started installing before this listener existed.
        watch(found.installing);
      })
      .catch(() => undefined);
  }

  const installed = (worker: WorkerLike) =>
    new Promise<boolean>((resolve) => {
      const check = () => {
        if (worker.state !== 'installing') resolve(worker.state !== 'redundant');
      };
      worker.addEventListener('statechange', check);
      check();
    });

  function apply(): void {
    applying = true;
    // A new click is a new wish: the reload asked for before was turned down in the browser's question about leaving.
    reloaded = false;
    const waiting = registration?.waiting;
    if (waiting) waiting.postMessage({ type: 'SKIP_WAITING' });
    else reloadOnce();
  }

  if (container) {
    container.addEventListener('controllerchange', () => {
      replaced = true;
      if (applying) reloadOnce();
      else setState('ready');
    });
    windowLike.addEventListener('visibilitychange', () => {
      if (!registration || !windowLike.isVisible() || now() - lastCheck < UPDATE_CHECK_INTERVAL_MS) return;
      lastCheck = now();
      registration.update().catch(() => undefined);
    });
    if (windowLike.isLoaded()) register();
    else windowLike.addEventListener('load', register);
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => state,
    apply,
    dismiss() {
      setState('idle');
    },
    async openNewest(mayOpen) {
      // Without a worker the page comes from the network.
      if (registration && container?.controller && !replaced) {
        const found = await registration.update().then(
          () => registration?.waiting ?? registration?.installing ?? null,
          () => null,
        );
        const ready = replaced || (found !== null && (await installed(found)));
        if (!ready) return 'none';
      }
      if (!mayOpen()) return 'held';
      apply();
      return 'opened';
    },
  };
}

export function startServiceWorker(): UpdateStore {
  const supported = 'serviceWorker' in navigator;
  return createUpdateStore({
    container: supported ? navigator.serviceWorker : null,
    windowLike: {
      isLoaded: () => document.readyState === 'complete',
      isVisible: () => document.visibilityState === 'visible',
      addEventListener: (type, listener) => (type === 'load' ? window : document).addEventListener(type, listener),
    },
    now: () => Date.now(),
    reload: () => window.location.reload(),
  });
}
