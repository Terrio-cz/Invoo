import { diffDays } from './dates';

export const BACKUP_MAX_AGE_DAYS = 30;
export const INVOICES_WITHOUT_BACKUP = 3;
export const SNOOZE_DAYS = 7;

export interface BackupReminderInput {
  invoiceCount: number;
  lastBackupAt: string | null;
  snoozedOn: string | null;
  today: string;
  persistent: boolean;
  canWrite: boolean;
  legacyBlocking: boolean;
  /** The linked file holds the data, which does the work of a backup. */
  fileSaved: boolean;
}

/** Why to remind the user of a backup, or null when there is no reason to; all dates are ISO. */
export function backupReminder({
  invoiceCount,
  lastBackupAt,
  snoozedOn,
  today,
  persistent,
  canWrite,
  legacyBlocking,
  fileSaved,
}: BackupReminderInput): 'never' | 'old' | null {
  // In these states the app already shows a stronger warning about saving.
  if (!persistent || !canWrite || legacyBlocking) return null;
  if (invoiceCount === 0 || fileSaved) return null;
  if (snoozedOn !== null) {
    const snoozedFor = diffDays(snoozedOn, today);
    // A snooze date in the future (the clock moved back) must not mute the reminder for good.
    if (snoozedFor >= 0 && snoozedFor < SNOOZE_DAYS) return null;
  }
  if (lastBackupAt === null) return invoiceCount >= INVOICES_WITHOUT_BACKUP ? 'never' : null;
  const age = diffDays(lastBackupAt, today);
  // One day ahead is time-zone travel; further ahead is a wrong date, which would mute the reminder for good.
  return age > BACKUP_MAX_AGE_DAYS || age < -1 ? 'old' : null;
}
