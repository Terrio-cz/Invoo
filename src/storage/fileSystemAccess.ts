// The part of the File System Access API lib.dom does not describe; only Chromium browsers have it.
interface FilePickerOptions {
  id: string;
  types: { description: string; accept: Record<string, string[]> }[];
}

interface FilePickers {
  showOpenFilePicker(options: FilePickerOptions & { multiple: false }): Promise<FileSystemFileHandle[]>;
  showSaveFilePicker(options: FilePickerOptions & { suggestedName: string }): Promise<FileSystemFileHandle>;
}

interface PermissionMethods {
  queryPermission(descriptor: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(descriptor: { mode: 'readwrite' }): Promise<PermissionState>;
}

/** Where the support is looked for: `window`, or its stand-in in tests. */
export interface FileAccessScope {
  isSecureContext: boolean;
  self: unknown;
  top: unknown;
  indexedDB?: unknown;
  navigator: { locks?: unknown };
  showOpenFilePicker?: unknown;
  showSaveFilePicker?: unknown;
}

export type FileAccessSupport = 'ok' | 'insecure' | 'embedded' | 'unsupported';

/** Whether this page can keep a file linked; decided by the features only, never by the browser's name. */
export function fileAccessSupport(scope: FileAccessScope): FileAccessSupport {
  if (!scope.isSecureContext) return 'insecure';
  if (scope.top !== scope.self) return 'embedded';
  const pickers = typeof scope.showOpenFilePicker === 'function' && typeof scope.showSaveFilePicker === 'function';
  return pickers && scope.indexedDB && scope.navigator.locks ? 'ok' : 'unsupported';
}

const OPTIONS: FilePickerOptions = {
  id: 'invoo-data',
  types: [{ description: 'Data Invoo', accept: { 'application/json': ['.json'] } }],
};

async function unlessCancelled<T>(picked: Promise<T>): Promise<T | null> {
  try {
    return await picked;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }
}

/** The file the user chose; null when they closed the picker. */
export async function pickExistingFile(
  pickers = window as unknown as FilePickers,
): Promise<FileSystemFileHandle | null> {
  const files = await unlessCancelled(pickers.showOpenFilePicker({ ...OPTIONS, multiple: false }));
  return files?.[0] ?? null;
}

/** A file made by the user; an existing one picked here is emptied by the browser, so it is never used to link one. */
export function pickNewFile(pickers = window as unknown as FilePickers): Promise<FileSystemFileHandle | null> {
  return unlessCancelled(pickers.showSaveFilePicker({ ...OPTIONS, suggestedName: 'invoo-data.json' }));
}

export function filePermission(handle: FileSystemFileHandle): Promise<PermissionState> {
  return (handle as unknown as PermissionMethods).queryPermission({ mode: 'readwrite' });
}

/** Lets the browser ask the user, so it works only right after a click. */
export function askFilePermission(handle: FileSystemFileHandle): Promise<PermissionState> {
  return (handle as unknown as PermissionMethods).requestPermission({ mode: 'readwrite' });
}
