import { db } from '@/db';
import { notifications, prayerInteractions, prayers, users } from '@/db/schema';
import { eq, and, desc, count, inArray, isNull, ne } from 'drizzle-orm';
import { howAnswered } from '@/lib/answered-sky';
import { SHOWN_TYPES } from '@/lib/notification-types';
import { sendAnsweredEmail, sendMessageEmail, sendPrayedForEmail } from './email.service';
import { notRemovedByModeration } from './public-visibility';

export async function createNotification(data: {
  userId: string;
  type: typeof notifications.$inferInsert['type'];
  relatedPrayerId?: string;
  relatedInteractionId?: string;
}) {
  const [notification] = await db.insert(notifications).values(data).returning();
  return notification;
}

export async function getNotificationsForUser(userId: string, limit = 20) {
  return db
    .select()
    .from(notifications)
    .where(and(eq(notifications.userId, userId), inArray(notifications.type, SHOWN_TYPES)))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}

export async function getUnreadCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ count: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.read, false), inArray(notifications.type, SHOWN_TYPES)));
  return Number(row?.count ?? 0);
}

export async function markAllRead(userId: string) {
  await db
    .update(notifications)
    .set({ read: true })
    .where(eq(notifications.userId, userId));
}

export async function markNotificationRead(id: string, userId: string) {
  await db
    .update(notifications)
    .set({ read: true })
    .where(and(eq(notifications.id, id), eq(notifications.userId, userId)));
}

/** Someone who can be emailed. "Off" means no emails at all. */
async function reachable(userId: string) {
  const [user] = await db.select().from(users).where(and(eq(users.id, userId), ne(users.emailPreference, 'off'))).limit(1);
  return user?.email ? { ...user, email: user.email } : null;
}

/** `first` comes from the count itself, so two people praying at once can't both think they were second. */
export async function notifyPrayerAuthor(prayerId: string, first: boolean) {
  const [prayer] = await db.select().from(prayers).where(eq(prayers.id, prayerId)).limit(1);
  if (!prayer?.authorId) return;

  await createNotification({ userId: prayer.authorId, type: 'someone_prayed', relatedPrayerId: prayerId });

  // The first prayer means the most. An email for every one after it would be noise.
  if (!first) return;
  const user = await reachable(prayer.authorId);
  if (user?.notifyOnPrayed) await sendPrayedForEmail(user, prayer);
}

export async function notifyMessageReceived(interactionId: string) {
  const [interaction] = await db
    .select({ prayerId: prayers.id, authorId: prayers.authorId })
    .from(prayerInteractions)
    .innerJoin(prayers, eq(prayers.id, prayerInteractions.prayerId))
    .where(eq(prayerInteractions.id, interactionId))
    .limit(1);
  if (!interaction?.authorId) return;

  await createNotification({
    userId: interaction.authorId,
    type: 'message_received',
    relatedPrayerId: interaction.prayerId,
    relatedInteractionId: interactionId,
  });

  const user = await reachable(interaction.authorId);
  if (user?.notifyOnMessage) await sendMessageEmail(user, interactionId);
}

/** Everyone with an account who prayed for it hears the good news, once. */
export async function notifyPrayerAnswered(prayerId: string) {
  const [prayer] = await db
    .select()
    .from(prayers)
    .where(and(eq(prayers.id, prayerId), eq(prayers.status, 'answered'), isNull(prayers.groupId), notRemovedByModeration))
    .limit(1);
  if (!prayer) return;

  const prayed = await db
    .selectDistinct({ userId: users.id })
    .from(prayerInteractions)
    .innerJoin(users, eq(users.id, prayerInteractions.userId))
    .where(and(eq(prayerInteractions.prayerId, prayerId), prayer.authorId ? ne(users.id, prayer.authorId) : undefined));
  if (prayed.length === 0) return;

  await db.insert(notifications).values(prayed.map(({ userId }) => ({ userId, type: 'prayer_answered' as const, relatedPrayerId: prayerId })));

  const answered = { id: prayer.id, name: prayer.isAnonymous ? null : prayer.displayName, hasStory: howAnswered(prayer) !== null };
  for (const { userId } of prayed) {
    const user = await reachable(userId);
    if (!user) continue;
    // One bad address must not keep the news from everyone after it.
    await sendAnsweredEmail(user, answered).catch((err) => console.error('[notifyPrayerAnswered] email failed:', err));
  }
}
