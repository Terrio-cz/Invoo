import { emptyAppData } from '../storage/appData';
import { DATA_KEY } from '../storage/appDataStorage';
import { AutomaticSignIn } from '../storage/automaticSignIn';
import { DriveAccess } from '../storage/driveAccess';
import { DriveApi } from '../storage/driveApi';
import { DriveConnection, type ConnectOutcome } from '../storage/driveConnection';
import { driveFileAccess } from '../storage/driveFile';
import { DRIVE_SCOPE, takeReturn, type SignInReturn } from '../storage/driveSignIn';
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
  /** The addresses the browser left for. */
  readonly left: string[] = [];
  tab!: FakeTab;
  connection!: DriveConnection;
  access!: DriveAccess;
  automatic!: AutomaticSignIn;
  private states = 0;

  private constructor(readonly drive: FakeDrive) {}

  /** A page opened over this data. */
  static async open(drive: FakeDrive, data: object = emptyAppData()): Promise<DriveComputer> {
    const computer = new DriveComputer(drive);
    computer.storage.setItem(DATA_KEY, JSON.stringify(data));
    await computer.visit(null);
    return computer;
  }

  /** Closes the page and opens it again. */
  async visit(returned: SignInReturn | null = null): Promise<void> {
    this.tab?.close();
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
      leave: (url) => this.left.push(url),
      onReturned: (outcome) => this.said.push(outcome),
    });
    await this.connection.start(returned);
    await passTime(1_000);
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
