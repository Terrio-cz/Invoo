/** Every key the storage holds, to prove that nothing was written or removed. */
export function storageSnapshot(storage: Storage): Record<string, string | null> {
  const all: Record<string, string | null> = {};
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key !== null) all[key] = storage.getItem(key);
  }
  return all;
}
