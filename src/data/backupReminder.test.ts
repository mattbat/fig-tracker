import { beforeEach, describe, expect, it } from 'vitest';
import {
  backedUpRecently,
  backupReminderDue,
  formatBackupDate,
  lastBackupAt,
  markBackedUp,
  REMIND_AFTER_DAYS,
  snoozeReminder,
} from './backup';

describe('backup reminder schedule', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('tracks last backup date, recency, reminder threshold, and snooze', () => {
    const day = 24 * 60 * 60 * 1000;
    const t0 = new Date('2026-07-01T12:00:00Z').getTime();

    expect(lastBackupAt()).toBeNull();
    expect(formatBackupDate(null)).toBe('Never');
    expect(backedUpRecently(t0)).toBe(false);
    expect(backupReminderDue(false, t0)).toBe(false);
    expect(backupReminderDue(true, t0)).toBe(true);

    markBackedUp(t0);
    expect(lastBackupAt()).toBe(t0);
    expect(formatBackupDate(t0)).toContain('2026');
    expect(backedUpRecently(t0 + 1000)).toBe(true);
    expect(backupReminderDue(true, t0 + 10 * day)).toBe(false);
    expect(backupReminderDue(true, t0 + (REMIND_AFTER_DAYS + 1) * day)).toBe(true);

    snoozeReminder(t0 + (REMIND_AFTER_DAYS + 1) * day);
    expect(backupReminderDue(true, t0 + (REMIND_AFTER_DAYS + 2) * day)).toBe(false);
  });
});
