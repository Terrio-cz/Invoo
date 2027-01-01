import type { AutomaticSignIn } from './automaticSignIn';
import type { DriveAccess, DriveAccount } from './driveAccess';
import { DriveError, type DriveApi } from './driveApi';
import { openDriveFile, type DriveFile } from './driveFile';
import { RETURN_MS } from './driveRenewal';
import { beginSignIn, type SignInDeps, type SignInRequest, type SignInReturn } from './driveSignIn';
import { leavePage, type LeavingPage } from './leavingPage';
import { retryDelay, type LinkedFileSync } from './linkedFileSync';
import type { LinkTarget } from './linkTarget';

export interface DriveConnectionState {
  /**
   * `leaving`: the browser is on its way to Google after a click; `renewing`: without one. `finishing`: Google has let
   * the user in after a click, the file is being opened. `disconnecting`: the browser is forgetting the link.
   */
  phase: 'idle' | 'leaving' | 'renewing' | 'finishing' | 'disconnecting';
  /** Only a click of the user renews the access. */
  needsUser: boolean;
  /** The e-mails when the user signed in to another account than the one that holds the data. */
  other: { signedIn: string | null; linked: string | null } | null;
}

/** What came of a sign-in or a connection; `left`: the browser is on its way to Google. */
export type ConnectOutcome =
  | 'left'
  | 'connected'
  /** Connected, but the data is not saved there yet: the state of the link says why. */
  | 'unsettled'
  | 'cancelled'
  | 'otherAccount'
  /** A form with changes is open. */
  | 'held'
  /** The browser storage does not hold the data, or refuses to note the sign-in. */
  | 'notStored'
  | 'offline'
  | 'full'
  /** The browser came back from a sign-in it knows nothing about, as after one begun in another window. */
  | 'unknown'
  | 'failed';

export interface DriveConnectionDeps {
  signIn: SignInDeps;
  access: DriveAccess;
  automatic: AutomaticSignIn;
  api: DriveApi;
  sync: LinkedFileSync<LinkTarget>;
  isOnline: () => boolean;
  /** The browser storage holds the data, so leaving the page loses nothing. */
  isStored: () => boolean;
  page: LeavingPage;
  /** Tells the user how the sign-in they came back from ended. */
  onReturned: (outcome: ConnectOutcome) => void;
}

// After a click nothing can be typed on the page, so a slow connection gets the time an automatic renewal must not take.
const CLICK_LEAVING_MS = 30_000;
const IDLE: DriveConnectionState = { phase: 'idle', needsUser: false, other: null };

/**
 * Connects the data to the user's Google Drive and keeps the access alive. What is saved and loaded is the engine's
 * business (LinkedFileSync); this only gives it the file, and the access to it.
 */
export class DriveConnection {
  private state = IDLE;
  private readonly listeners = new Set<() => void>();
  private started = false;
  private looking = false;
  private failures = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly deps: DriveConnectionDeps) {}

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getState = (): DriveConnectionState => this.state;

  /** Finishes the sign-in the page was opened with, once. */
  async start(returned: SignInReturn | null): Promise<void> {
    if (this.started) return;
    this.started = true;
    if (returned === null) return;
    if (returned.kind === 'foreign') {
      this.deps.onReturned('unknown');
      return;
    }
    const { access, automatic } = this.deps;
    automatic.returned(returned);
    const byUser = returned.mode === 'click';
    if (returned.kind === 'refused') {
      if (byUser) this.deps.onReturned('cancelled');
      await this.look(() => false, '');
      return;
    }
    const { token, expiresAt, switchTo } = returned;
    const stored = access.write({ token, expiresAt, account: null });
    // An access the browser cannot keep would be fetched again every ten minutes for good: the user's click is next.
    if (!stored) automatic.switchOff();
    if (byUser) {
      this.deps.onReturned(stored ? await this.finish(true, switchTo) : 'notStored');
      return;
    }
    // Disconnected in another tab while the browser was at Google: nothing is left that would use the access.
    if (stored && !(await this.linkedFile())) access.clear();
    // Renewed without the user: whose the access is, is found out as quietly.
    await this.look(() => false, '');
  }

  /** The user's click. Leaves for Google, unless the access is still here. */
  async connect(returnTo: string): Promise<ConnectOutcome> {
    const { access } = this.deps;
    const obstacle = this.obstacle();
    if (obstacle) return obstacle;
    const linked = await this.linkedFile();
    if (this.state.other) access.clear();
    // The file could not be opened after the last sign-in: there is no need for another one.
    else if (access.read()) return this.finish(true);
    return this.signIn({ returnTo, email: linked?.email ?? null });
  }

  /** Why the page cannot be left now. */
  private obstacle(): ConnectOutcome | null {
    const { isOnline, isStored, sync } = this.deps;
    if (sync.isHeld()) return 'held';
    if (!isStored()) return 'notStored';
    return isOnline() ? null : 'offline';
  }

  private signIn(request: Omit<SignInRequest, 'mode'>): ConnectOutcome {
    const url = beginSignIn(this.deps.signIn, { mode: 'click', ...request });
    if (url === null) return 'notStored';
    this.leave(url, true);
    return 'left';
  }

  /** Goes on with the account signed in to, though the data is in another one; that file stays as it is. */
  async takeOtherAccount(returnTo: string): Promise<ConnectOutcome> {
    const { access } = this.deps;
    const signedIn = this.state.other?.signedIn ?? null;
    if (signedIn !== null && access.read() === null) {
      return this.obstacle() ?? this.signIn({ returnTo, email: signedIn, switchTo: signedIn });
    }
    return this.openAnew(returnTo);
  }

  /** Links a new file after the user deleted the one with the data. */
  saveAgain(returnTo: string): Promise<ConnectOutcome> {
    return this.openAnew(returnTo);
  }

  private openAnew(returnTo: string): Promise<ConnectOutcome> {
    const account = this.deps.access.read()?.account;
    return account ? this.whileFinishing(() => this.open(account)) : this.connect(returnTo);
  }

  /**
   * Forgets the access, the account and the link in this browser; the file, the data here and other browsers stay.
   * What must never be undone needs no write the browser could refuse: without the access nothing is sent, and
   * without the memory of the renewal nothing signs in by itself, also when the page is closed right now. False when
   * the browser refused to forget the link: it then waits for a click of the user, to sign in or to disconnect again.
   */
  async disconnect(): Promise<boolean> {
    const { access, automatic, api, sync } = this.deps;
    access.clear();
    automatic.forget();
    // A request under way would hold the link for as long as it takes, a large upload for minutes.
    api.stop();
    clearTimeout(this.timer);
    this.publish({ ...IDLE, phase: 'disconnecting' });
    // The user may have linked a file on the disk since.
    const done = await sync.unlink((target) => target.kind === 'drive');
    this.publish(IDLE);
    return done;
  }

  /**
   * Looks whether the access lasts, and renews it when that is due and `isSafe`: nothing on the page would be lost by
   * leaving it.
   */
  async look(isSafe: () => boolean, returnTo: string): Promise<void> {
    if (this.looking || this.state.phase !== 'idle') return;
    this.looking = true;
    try {
      await this.renew(isSafe, returnTo);
    } finally {
      this.looking = false;
    }
  }

  private async renew(isSafe: () => boolean, returnTo: string): Promise<void> {
    const { access, automatic } = this.deps;
    const linked = await this.linkedFile();
    if (!linked) {
      this.update({ needsUser: false, other: null });
      return;
    }
    const held = access.read();
    if (held && held.account?.id !== linked.accountId) {
      if (!this.state.other) await this.finish(false);
      return;
    }
    const step = automatic.step(isSafe());
    this.update({ needsUser: step === 'button', other: null });
    clearTimeout(this.timer);
    if (step === 'wait') this.lookAfter(RETURN_MS);
    if (step !== 'redirect') return;
    // Asked again after the check of Google: the user may have opened a form or disconnected meanwhile.
    const url = await automatic.attempt(isSafe, { returnTo, email: linked.email });
    if (url !== null) this.leave(url, false);
  }

  private lookAfter(delay: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.look(() => false, ''), delay);
  }

  private leave(url: string, byUser: boolean): void {
    this.update({ phase: byUser ? 'leaving' : 'renewing' });
    const stayed = (why: 'back' | 'silent') => {
      const pending = this.deps.automatic.gaveUp(url);
      this.update({ phase: 'idle' });
      // The page was taken away from the user for it, so it owes them a word, unless the page opened since has said
      // how that sign-in ended: the browser may show this one again from its history.
      if (byUser && pending) this.deps.onReturned(why === 'back' ? 'cancelled' : 'failed');
      void this.look(() => false, '');
    };
    leavePage(this.deps.page, url, stayed, byUser ? CLICK_LEAVING_MS : undefined);
  }

  /**
   * Google let the user in: finds out who it is, and gives the engine the file, or the access to the one it has.
   * The renewal asks Google for the account of the link, so it is switched on only here and in `open`, through
   * `renewAlone`, and off while the access is of another account.
   * `byUser`: after a click, so the page says that it is working; without one it stays as it is. `switchTo`: the
   * account the user chose instead of the one with the data.
   */
  private async finish(byUser: boolean, switchTo: string | null = null): Promise<ConnectOutcome> {
    const work = async (): Promise<ConnectOutcome> => {
      const { access, api, automatic, sync } = this.deps;
      const held = access.read();
      if (!held) return 'failed';
      const account = held.account ?? (await api.account(held.token));
      if (!held.account && access.read()?.token === held.token) access.write({ ...held, account });
      const linked = await this.linkedFile();
      if (linked && linked.accountId !== account.id) {
        automatic.switchOff();
        if (switchTo !== null && account.email === switchTo) return this.open(account);
        this.update({ other: { signedIn: account.email, linked: linked.email } });
        return 'otherAccount';
      }
      this.update({ other: null, needsUser: false });
      if (linked) {
        await this.renewAlone(account);
        await sync.retry();
        return this.settled();
      }
      if (byUser) return this.open(account);
      // Disconnected in another tab meanwhile.
      access.clear();
      return 'cancelled';
    };
    const outcome = await (byUser ? this.whileFinishing(work) : this.attempt(work));
    // Whose the access is could not be found out, and the engine sends nothing until then: asked again ever less
    // often, as the engine does with a file out of reach.
    const failed = outcome === 'failed' || outcome === 'offline';
    if (failed) this.lookAfter(retryDelay(this.failures));
    this.failures = failed ? this.failures + 1 : 0;
    return outcome;
  }

  /**
   * Switches the renewal on when the link is of the account whose access is held. Both are looked at with nothing
   * awaited before the note is made: a disconnection meanwhile, also one whose link the browser refused to forget, or
   * a link it refused to write must not leave the browser signing in by itself.
   */
  private async renewAlone(account: DriveAccount): Promise<void> {
    const { access, automatic } = this.deps;
    const linked = await this.linkedFile();
    if (linked?.accountId === account.id && access.tokenFor(account.id) !== null) automatic.switchOn();
  }

  private async open(account: DriveAccount): Promise<ConnectOutcome> {
    const { access, api, sync } = this.deps;
    const file = await openDriveFile(api, account);
    // Looked at when the link's turn comes: after a disconnection in another tab meanwhile it must not come back.
    const linked = await sync.connect(file, false, () => access.tokenFor(account.id) !== null);
    if (!linked) return 'cancelled';
    await this.renewAlone(account);
    this.update({ other: null, needsUser: false });
    return this.settled();
  }

  private async settled(): Promise<ConnectOutcome> {
    const { sync } = this.deps;
    // The engine looks twice before it asks about a file it sees for the first time; what the page says next is
    // worth the second look.
    if (sync.getState().link.kind === 'starting') await sync.retry();
    return sync.getState().link.kind === 'saved' ? 'connected' : 'unsettled';
  }

  private async whileFinishing(work: () => Promise<ConnectOutcome>): Promise<ConnectOutcome> {
    this.update({ phase: 'finishing' });
    try {
      return await this.attempt(work);
    } finally {
      this.update({ phase: 'idle' });
    }
  }

  private async attempt(work: () => Promise<ConnectOutcome>): Promise<ConnectOutcome> {
    try {
      return await work();
    } catch (error) {
      const reason = error instanceof DriveError ? error.reason : 'failed';
      // The access ended under the work, as after a disconnection in another tab.
      if (reason === 'permission') return 'cancelled';
      return reason === 'offline' || reason === 'full' ? reason : 'failed';
    }
  }

  private async linkedFile(): Promise<DriveFile | null> {
    const linked = await this.deps.sync.linked();
    return linked?.kind === 'drive' ? linked : null;
  }

  private update(change: Partial<DriveConnectionState>): void {
    this.publish({ ...this.state, ...change });
  }

  private publish(state: DriveConnectionState): void {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}
