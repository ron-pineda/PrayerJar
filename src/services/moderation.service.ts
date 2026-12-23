import { db } from '@/db';
import { reports, prayers, prayerInteractions } from '@/db/schema';
import { eq } from 'drizzle-orm';

export async function reportContent(data: {
  reporterId: string | null;
  prayerId?: string;
  interactionId?: string;
  reason: string;
}) {
  const [report] = await db.insert(reports).values(data).returning();
  return report;
}

export async function getPendingReports() {
  return db.select().from(reports).where(eq(reports.status, 'pending')).orderBy(reports.createdAt);
}

/**
 * Report status is the moderation-removal marker (pj-s28-10).
 *
 * `'reviewed'` means one thing only: an admin pressed "Remove Content"
 * (`rejectContent`). Both keep-content outcomes, "Dismiss Report (Keep
 * Content)" here and plain "Dismiss", land on `'dismissed'`. The admin_actions
 * row still records which button was used.
 *
 * `markPrayerAnswered` and `answerPrayer` refuse any prayer with a `'reviewed'`
 * report, so an author cannot put moderated content back on a wall. Do not
 * write `'reviewed'` anywhere else without revisiting those guards.
 *
 * Before this change approveReport also wrote `'reviewed'`, so older reviewed
 * rows mix kept and removed content. They are all treated as removed.
 */
export async function approveReport(reportId: string) {
  await db.update(reports).set({ status: 'dismissed' }).where(eq(reports.id, reportId));
}

export async function rejectContent(reportId: string) {
  const [report] = await db.select().from(reports).where(eq(reports.id, reportId)).limit(1);
  if (!report) return;

  if (report.prayerId) {
    await db.update(prayers).set({ status: 'expired' }).where(eq(prayers.id, report.prayerId));
  }
  if (report.interactionId) {
    await db.update(prayerInteractions).set({ message: null }).where(eq(prayerInteractions.id, report.interactionId));
  }

  await db.update(reports).set({ status: 'reviewed' }).where(eq(reports.id, reportId));
}

export async function dismissReport(reportId: string) {
  await db.update(reports).set({ status: 'dismissed' }).where(eq(reports.id, reportId));
}
