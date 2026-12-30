import { describe, expect, it } from 'vitest';
import { fileAccessSupport, pickExistingFile, pickNewFile, type FileAccessScope } from './fileSystemAccess';

const top = {};
const chromium: FileAccessScope = {
  isSecureContext: true,
  self: top,
  top,
  indexedDB: {},
  navigator: { locks: {} },
  showOpenFilePicker: () => undefined,
  showSaveFilePicker: () => undefined,
};

describe('fileAccessSupport', () => {
  it.each<[string, Partial<FileAccessScope>, string]>([
    ['everything it needs', {}, 'ok'],
    ['no secure connection', { isSecureContext: false, showOpenFilePicker: undefined }, 'insecure'],
    ['a frame around it', { top: {} }, 'embedded'],
    ['no open picker', { showOpenFilePicker: undefined }, 'unsupported'],
    ['no save picker', { showSaveFilePicker: undefined }, 'unsupported'],
    ['no IndexedDB', { indexedDB: undefined }, 'unsupported'],
    ['no Web Locks', { navigator: {} }, 'unsupported'],
  ])('with %s answers by the features', (_case, changes, expected) => {
    expect(fileAccessSupport({ ...chromium, ...changes })).toBe(expected);
  });
});

describe('file pickers', () => {
  const failing = (name: string) => {
    const pick = () => Promise.reject(new DOMException('', name));
    return { showOpenFilePicker: pick, showSaveFilePicker: pick };
  };

  it('return null when the user closes them', async () => {
    expect(await pickExistingFile(failing('AbortError'))).toBeNull();
    expect(await pickNewFile(failing('AbortError'))).toBeNull();
  });

  it('report a picker the browser refused to open', async () => {
    await expect(pickExistingFile(failing('SecurityError'))).rejects.toMatchObject({ name: 'SecurityError' });
  });
});
