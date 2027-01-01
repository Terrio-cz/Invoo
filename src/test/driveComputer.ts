import { emptyAppData } from '../storage/appData';
import { DATA_KEY } from '../storage/appDataStorage';
import { AutomaticSignIn } from '../storage/automaticSignIn';
import { DriveAccess } from '../storage/driveAccess';
import { DriveApi } from '../storage/driveApi';
import { DriveConnection, type ConnectOutcome } from '../storage/driveConnection';
import { driveFileAccess } from '../storage/driveFile';
import { DRIVE_SCOPE, takeReturn, type SignInReturn } from '../storage/driveSignIn';
import type { LeavingPage } from '../storage/leavingPage';
import { MemoryStorage } from '../storage/memoryStorage';
import { FakeBrowser, FakeTab, passTime } from './fakeLinkedFile';
import type { FakeDrive } from './fakeDrive';

export const APP_URL = 'https://app.example.test/Invoo/';

/** One browser with Invoo, and the page open in it. */
export class DriveComputer {
  readonly storage = new MemoryStorage();
  readonly browser = new FakeBrowser(this.storage);
  online = true;
  /** What the page says about the last sign-in. */
  readonly said: ConnectOutcome[] = [];
  /** How it was with the link each time the page spoke. */
  readonly saidWhile: string[] = [];
  /** The addresses the browser left for. */
  readonly left: string[] = [];
  tab!: FakeTab;
  connection!: DriveConnection;
  access!: DriveAccess;
  automatic!: AutomaticSignIn;
  /** Google does not answer: the page left lives on. */
  silent = false;
  /** How many times the page stopped what was loading. */
  stops = 0;
  private states = 0;
  private page: EventTarget | null = null;
  private pageBefore: EventTarget | null = null;

  private constructor(readonly drive: FakeDrive) {}

  /** A page opened over this data. */
  static async open(drive: FakeDrive, data: object = emptyAppData()): Promise<DriveComputer> {
    const computer = new DriveComputer(drive);
    computer.storage.setItem(DATA_KEY, JSON.stringify(data));
    await computer.visit(null);
    return computer;
  }

  /**
   * Another computer started from a copy of this browser profile, as after moving the disk or putting a backup of it
   * back: the same data, the same records of the link and the same access.
   */
  async copy(drive: FakeDrive = this.drive): Promise<DriveComputer> {
    const copy = new DriveComputer(drive);
    for (let i = 0; i < this.storage.length; i += 1) {
      const key = this.storage.key(i) ?? '';
      copy.storage.setItem(key, this.storage.getItem(key) ?? '');
    }
    Object.assign(copy.browser.records, { link: this.browser.records.link, replaced: this.browser.records.replaced });
    await copy.visit(null);
    return copy;
  }

  /** Closes the page and opens it again. */
  async visit(returned: SignInReturn | null = null): Promise<void> {
    this.tab?.close();
    this.browser.releaseLock();
    this.pageBefore = this.page;
    this.page = new EventTarget();
    const now = () => Date.now();
    const isOnline = () => this.online;
    const send = (url: string, init: RequestInit) =>
      this.online ? this.drive.fetch(url, init) : Promise.reject(new TypeError('Failed to fetch'));
    const newState = () => `state-${(this.states += 1)}`;
    const signIn = { storage: this.storage, clientId: 'client', appUrl: APP_URL, newState, now };
    this.access = new DriveAccess(this.storage, now);
    const api = new DriveApi({ tokens: this.access, fetch: send, isOnline });
    this.automatic = new AutomaticSignIn({ ...signIn, access: this.access, fetch: send, isOnline });
    this.tab = await new FakeTab(this.browser, driveFileAccess(api, this.access)).open();
    this.connection = new DriveConnection({
      signIn,
      access: this.access,
      automatic: this.automatic,
      api,
      sync: this.tab.sync,
      isOnline,
      isStored: () => true,
      page: this.leavingPage(this.page),
      onReturned: (outcome) => {
        this.said.push(outcome);
        this.saidWhile.push(this.tab.state.kind);
      },
    });
    await this.connection.start(returned);
    await passTime(1_000);
  }

  /** The user presses Back at Google, and the browser shows the page as it was. */
  goBack(): void {
    this.page?.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  }

  /** The browser shows the page it left before the last visit again, as kept in its history. */
  showPageBefore(): void {
    this.pageBefore?.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
  }

  private leavingPage(page: EventTarget): LeavingPage {
    // The timers of a page that was left stop with it.
    const lives = () => this.silent && this.page === page;
    return {
      location: { assign: (url: string | URL) => void this.left.push(String(url)) },
      stop: () => void (this.stops += 1),
      setTimeout: (task: () => void, delay: number) => setTimeout(() => lives() && task(), delay),
      clearTimeout: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
      addEventListener: page.addEventListener.bind(page),
      removeEventListener: page.removeEventListener.bind(page),
    } as unknown as LeavingPage;
  }

  /** Google answers the last sign-in, and the browser opens the app with the answer. */
  async comeBack(answer: Record<string, string>): Promise<SignInReturn | null> {
    const state = new URL(this.left.at(-1) ?? '').searchParams.get('state') ?? '';
    const hash = `#${new URLSearchParams({ state, ...answer })}`;
    const page = { location: { hash, pathname: '/Invoo/', search: '' }, history: { replaceState: () => {} } };
    const returned = takeReturn(page, this.storage, Date.now());
    await this.visit(returned);
    return returned;
  }

  /** The user lets Invoo in with the account. */
  letIn(account: string): Promise<SignInReturn | null> {
    return this.comeBack({ access_token: this.drive.issue(account), expires_in: '3599', scope: DRIVE_SCOPE });
  }

  /** Connects the Drive of the account, from the button to the saved data. */
  async connect(account = 'jana'): Promise<void> {
    await this.connection.connect('#faktury');
    await this.letIn(account);
  }
}
