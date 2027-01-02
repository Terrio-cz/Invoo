// What a storage refused to take, kept for the visit: the page that asked may unmount and read again.
const refused = new WeakMap<Storage, Map<string, string>>();

export function readKeptChoice(storage: Storage, key: string): string | null {
  return refused.get(storage)?.get(key) ?? storage.getItem(key);
}

/** Never throws: a full storage must not break the button that made the choice. */
export function keepChoice(storage: Storage, key: string, value: string): void {
  try {
    storage.setItem(key, value);
    refused.get(storage)?.delete(key);
  } catch {
    refused.set(storage, (refused.get(storage) ?? new Map<string, string>()).set(key, value));
  }
}
