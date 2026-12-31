import type { AutomaticSignIn } from './automaticSignIn';
import type { DriveAccess, DriveAccount } from './driveAccess';
import { DriveError, type DriveApi } from './driveApi';
import { openDriveFile, type DriveFile } from './driveFile';
import type { Disconnecting } from './disconnecting';
import { RETURN_MS } from './driveRenewal';
import { beginSignIn, type SignInDeps, type SignInRequest, type SignInReturn } from './driveSignIn';
import { leavePage, type LeavingPage } from './leavingPage';
import type { LinkedFileSync } from './linkedFileSync';
import type { LinkTarget } from './linkTarget';

export interface DriveConnectionState {
  /**
   * `leaving`: the browser is on its way to Google after a click; `renewing`: without one. `finishing`: Google has let
   * the user in, the file is being opened. `disconnecting`: a request under way has to end first.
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
  disconnecting: Disconnecting;
  api: DriveApi;
  sync: LinkedFileSync<LinkTarget>;
  isOnline: () => boolean;
  /** The browser storage holds the data, so leaving the page loses nothing. */
  isStored: () => boolean;
  page: LeavingPage;
  /** Tells the user how the sign-in they came back from ended. */
  onReturned: (outcome: ConnectOutcome) => void;
}

// After a request that failed right after the sign-in.
const RETRY_MS = 30_000;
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
  private disconnects = 0;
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
    const outcome = stored ? await this.finish(byUser, switchTo) : 'notStored';
    if (byUser) this.deps.onReturned(outcome);
  }

  /** The user's click. Leaves for Google, unless the access is still here. */
  async connect(returnTo: string): Promise<ConnectOutcome> {
    const { access, disconnecting } = this.deps;
    const obstacle = this.obstacle();
    if (obstacle) return obstacle;
    if (disconnecting.is() && !(await this.finishDisconnecting())) return 'failed';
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
    this.leave(url, 'leaving');
    return 'left';
  }

  /** Goes on with the account signed in to, though the data is in another one; that file stays as it is. */
  async takeOtherAccount(returnTo: string): Promise<ConnectOutcome> {
    const { access, automatic } = this.deps;
    const signedIn = this.state.other?.signedIn ?? null;
    if (signedIn !== null && access.read() === null) {
      return this.obstacle() ?? this.signIn({ returnTo, email: signedIn, switchTo: signedIn });
    }
    automatic.switchOn();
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
   * Forgets the access and the account in this browser. The file, the data here and other browsers stay. False when
   * the browser refused to forget the link; it is tried again at every look, and nothing is sent to Google meanwhile.
   */
  async disconnect(): Promise<boolean> {
    // All of this at once: the page may be closed while the link waits for a request under way.
    this.deps.access.clear();
    this.deps.automatic.forget();
    this.deps.disconnecting.begin();
    this.disconnects += 1;
    clearTimeout(this.timer);
    this.publish({ ...IDLE, phase: 'disconnecting' });
    const done = await this.finishDisconnecting();
    this.publish(IDLE);
    return done;
  }

  private async finishDisconnecting(): Promise<boolean> {
    const { disconnecting, sync } = this.deps;
    // Another tab may have finished it, and the user may have linked something since.
    const done = await sync.unlink((target) => target.kind === 'drive' && disconnecting.is());
    if (done) disconnecting.end();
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
    const { access, automatic, disconnecting } = this.deps;
    if (disconnecting.is()) {
      await this.finishDisconnecting();
      return;
    }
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
    // The user may disconnect while Google is being checked.
    const { disconnects } = this;
    const stillSafe = () => isSafe() && this.disconnects === disconnects;
    const url = await automatic.attempt(stillSafe, { returnTo, email: linked.email });
    if (url !== null) this.leave(url, 'renewing');
  }

  private lookAfter(delay: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.look(() => false, ''), delay);
  }

  private leave(url: string, phase: 'leaving' | 'renewing'): void {
    this.update({ phase });
    leavePage(this.deps.page, url, () => {
      this.deps.automatic.gaveUp(url);
      this.update({ phase: 'idle' });
      void this.look(() => false, '');
    });
  }

  /**
   * Google let the user in: finds out who it is, and gives the engine the file, or the access to the one it has.
   * `switchTo`: the account the user chose instead of the one with the data.
   */
  private async finish(byUser: boolean, switchTo: string | null = null): Promise<ConnectOutcome> {
    const outcome = await this.whileFinishing(async () => {
      const { access, api, automatic, sync } = this.deps;
      const held = access.read();
      if (!held) return 'failed';
      const account = held.account ?? (await api.account(held.token));
      if (!held.account && access.read()?.token === held.token) access.write({ ...held, account });
      const linked = await this.linkedFile();
      if (linked && linked.accountId !== account.id) {
        if (switchTo !== null && account.email === switchTo) return this.open(account);
        automatic.switchOff();
        this.update({ other: { signedIn: account.email, linked: linked.email } });
        return 'otherAccount';
      }
      this.update({ other: null, needsUser: false });
      if (linked) {
        await sync.retry();
        return this.settled();
      }
      if (byUser) return this.open(account);
      // Disconnected in another tab meanwhile.
      access.clear();
      return 'cancelled';
    });
    // Whose the access is could not be found out, and the engine sends nothing until then.
    if (outcome === 'failed' || outcome === 'offline') this.lookAfter(RETRY_MS);
    return outcome;
  }

  private async open(account: DriveAccount): Promise<ConnectOutcome> {
    const file = await openDriveFile(this.deps.api, account);
    this.update({ other: null, needsUser: false });
    await this.deps.sync.connect(file, false);
    return this.settled();
  }

  private settled(): ConnectOutcome {
    return this.deps.sync.getState().link.kind === 'saved' ? 'connected' : 'unsettled';
  }

  private async whileFinishing(work: () => Promise<ConnectOutcome>): Promise<ConnectOutcome> {
    this.update({ phase: 'finishing' });
    try {
      return await work();
    } catch (error) {
      const reason = error instanceof DriveError ? error.reason : 'failed';
      return reason === 'offline' || reason === 'full' ? reason : 'failed';
    } finally {
      this.update({ phase: 'idle' });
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
