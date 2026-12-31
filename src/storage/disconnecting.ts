/** Next to the access, outside the app data. */
const KEY = 'invoo.drive.disconnecting.v1';

/**
 * The user has disconnected Google Drive, but the record of the link is still there: a request under way holds the
 * lock, or the browser refused. Until it is gone, no tab and no later visit may sign in by itself.
 */
export class Disconnecting {
  constructor(private readonly storage: Storage) {}

  is(): boolean {
    return this.storage.getItem(KEY) !== null;
  }

  begin(): void {
    try {
      this.storage.setItem(KEY, '1');
    } catch {
      // A full storage: the access is gone all the same, and the record goes as soon as the lock is free.
    }
  }

  end(): void {
    this.storage.removeItem(KEY);
  }
}
