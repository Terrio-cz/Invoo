import { isIsoDate } from '../domain/dates';

/** Outside the app data, so it is not part of a backup. */
const KEY = 'invoo.backupReminder.v1';

/** The day the backup reminder was last put off; null when never or when the stored value is not a date. */
export function readBackupSnooze(storage: Storage): string | null {
  const stored = storage.getItem(KEY);
  return stored !== null && isIsoDate(stored) ? stored : null;
}

export function saveBackupSnooze(storage: Storage, today: string): void {
  try {
    storage.setItem(KEY, today);
  } catch {
    // A full storage must not break the button: the snooze then lasts for the visit, in component state.
  }
}
