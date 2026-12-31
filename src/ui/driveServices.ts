import { AutomaticSignIn } from '../storage/automaticSignIn';
import { DriveAccess } from '../storage/driveAccess';
import { DriveApi } from '../storage/driveApi';
import { Disconnecting } from '../storage/disconnecting';
import { driveConfig, driveSupported } from '../storage/driveConfig';
import { randomState, type SignInDeps } from '../storage/driveSignIn';
import { browserStorage } from './browserStorage';

export interface DriveServices {
  /** False where Google Drive cannot be connected: nothing about it is shown then. */
  offered: boolean;
  signIn: SignInDeps;
  access: DriveAccess;
  automatic: AutomaticSignIn;
  disconnecting: Disconnecting;
  api: DriveApi;
}

let opened: DriveServices | null = null;

/** What the page needs to reach Google Drive, made once; making it sends nothing. */
export function driveServices(): DriveServices {
  opened ??= open();
  return opened;
}

function open(): DriveServices {
  const { storage, persistent } = browserStorage();
  const appUrl = new URL('.', window.location.href).href;
  const config = persistent && driveSupported(window) ? driveConfig(appUrl) : null;
  const now = () => Date.now();
  const send = (url: string, init: RequestInit) => fetch(url, init);
  const isOnline = () => navigator.onLine;
  const access = new DriveAccess(storage, now);
  const signIn = { storage, clientId: config?.clientId ?? '', appUrl, newState: randomState, now };
  return {
    offered: config !== null,
    signIn,
    access,
    disconnecting: new Disconnecting(storage),
    automatic: new AutomaticSignIn({ ...signIn, access, fetch: send, isOnline }),
    api: new DriveApi({ tokens: access, fetch: send, isOnline }),
  };
}
