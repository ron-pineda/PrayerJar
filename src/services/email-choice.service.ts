import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { users } from '@/db/schema';

/** Two choices: emails about prayer, and a morning email on top of them. Off means none. */
export async function chooseEmails(userId: string, { emails, morning }: { emails: boolean; morning: boolean }) {
  await db
    .update(users)
    .set({
      emailPreference: emails ? 'realtime' : 'off',
      notifyOnDigest: emails && morning,
      // Older, finer switches. Turning emails on means all of these again.
      ...(emails ? { notifyOnPrayed: true, notifyOnMessage: true } : {}),
    })
    .where(eq(users.id, userId));
}

export const stopEmails = (userId: string) => chooseEmails(userId, { emails: false, morning: false });

export async function getEmailChoice(userId: string): Promise<{ emails: boolean; morning: boolean }> {
  const [row] = await db.select({ pref: users.emailPreference, morning: users.notifyOnDigest }).from(users).where(eq(users.id, userId)).limit(1);
  const emails = Boolean(row && row.pref !== 'off');
  return { emails, morning: emails && row.morning };
}
