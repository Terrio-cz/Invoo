import type { FileAccessScope } from './fileSystemAccess';

/** What connecting Google Drive needs. */
export interface DriveConfig {
  /** Names Invoo to Google; public, as every address of the sign-in shows it. */
  clientId: string;
}

// Google lets this one sign in only from these addresses, so anywhere else it would end on an error page of Google's.
const CLIENT_ID = '260853632681-oam54kfdhe3us4d831h1b7645mrgs8to.apps.googleusercontent.com';
// The second is where Invoo ran before: should it be served there again, a Google Drive connected there goes on.
const REGISTERED_URLS = ['https://invoo.cz/', 'https://terrio-cz.github.io/Invoo/'];
const CLIENT_ID_SHAPE = /^[0-9a-z-]+\.apps\.googleusercontent\.com$/;

/**
 * Null where Google Drive cannot be offered: on an address (`appUrl`) not registered at Google, unless the build
 * names a client id of its own.
 */
export function driveConfig(
  appUrl: string,
  ofBuild: unknown = import.meta.env.VITE_DRIVE_CLIENT_ID,
): DriveConfig | null {
  const clientId = ofBuild ?? (REGISTERED_URLS.includes(appUrl) ? CLIENT_ID : null);
  return typeof clientId === 'string' && CLIENT_ID_SHAPE.test(clientId) ? { clientId } : null;
}

/** Whether this page can keep Google Drive connected. Google refuses to sign in inside an embedded page. */
export function driveSupported(scope: FileAccessScope): boolean {
  return scope.isSecureContext && scope.top === scope.self && Boolean(scope.indexedDB && scope.navigator.locks);
}
