import { toPublicPrayer } from '@/lib/public-prayer';
import { db } from '@/db';
import { prayerInteractions, prayers, reports, users } from '@/db/schema';
import { and, eq, gt, inArray, isNotNull, isNull, notExists, or, sql, desc, type SQL } from 'drizzle-orm';
import { moderateContent } from './ai.service';
import { logModerationRejection } from './moderation-log.service';
import { notifyPrayerAuthor, notifyMessageReceived } from './notification.service';
import { evaluateBadgesForUser, updateStreak } from './badge.service';
import { containsContactDetails } from '@/lib/contact-details';
import { hasPrivateLink } from '@/lib/private-link';
import { runAfter } from '@/lib/run-after';
import { firstName } from '@/lib/first-name';

export type PrayForInput = {
  prayerId: string;
  userId: string | null;
  message?: string;
  isAnonymous: boolean;
  latitude?: number | null;
  longitude?: number | null;
  country?: string | null;
};

/** Why a message was not delivered. */
export type MessageRefusal = 'moderation' | 'contact-details' | 'unavailable' | 'not-found';

export class ModerationError extends Error {
  constructor(
    message: MessageRefusal,
    /** The writer may be in crisis: show them help even though this was refused. */
    public readonly selfHarm = false,
  ) {
    super(message);
    this.name = 'ModerationError';
  }
}

/**
 * Every message passes here before it is saved. Unlike a prayer, a message
 * that could not be checked is not delivered: it goes straight to someone
 * who is hurting.
 */
async function checkMessage(message: string, userId: string | null) {
  if (containsContactDetails(message)) throw new ModerationError('contact-details');

  const moderation = await moderateContent(message);
  if (moderation.unavailable) throw new ModerationError('unavailable');
  if (!moderation.safe) {
    logModerationRejection({
      userId,
      contentType: 'interaction_message',
      contentSnippet: message,
      category: moderation.selfHarm ? 'selfHarm' : 'other',
      sourceRoute: 'services/interaction.checkMessage',
    }).catch(() => {});
    throw new ModerationError('moderation', moderation.selfHarm);
  }
  return { selfHarm: moderation.selfHarm };
}

/**
 * Attach the written prayer to an interaction already counted by
 * prayForRequest. Works once, within an hour, and only for whoever prayed. A
 * signed-out visitor proves that by holding the interaction id, which only
 * they were given. A prayer posted signed out takes a message only if its author
 * was given a private link; otherwise no one could read it.
 */
export async function addMessage(input: {
  interactionId: string;
  userId: string | null;
  message: string;
  isAnonymous: boolean;
}) {
  const checked = await checkMessage(input.message, input.userId);

  const [updated] = await db
    .update(prayerInteractions)
    .set({ message: input.message, isAnonymous: input.isAnonymous })
    .where(
      and(
        eq(prayerInteractions.id, input.interactionId),
        input.userId ? eq(prayerInteractions.userId, input.userId) : isNull(prayerInteractions.userId),
        isNull(prayerInteractions.message),
        inArray(
          prayerInteractions.prayerId,
          db.select({ id: prayers.id }).from(prayers).where(or(isNotNull(prayers.authorId), sql`substr(${prayers.id}::text, 15, 1) = '8'`)),
        ),
        gt(prayerInteractions.createdAt, sql`now() - interval '1 hour'`),
      ),
    )
    .returning({ id: prayerInteractions.id });
  if (!updated) throw new ModerationError('not-found');

  runAfter('notifyMessageReceived', () => notifyMessageReceived(updated.id));
  return checked;
}

export async function prayForRequest(input: PrayForInput) {
  if (input.message) await checkMessage(input.message, input.userId);

  const [interaction] = await db
    .insert(prayerInteractions)
    .values({
      prayerId: input.prayerId,
      userId: input.userId,
      message: input.message ?? null,
      isAnonymous: input.isAnonymous,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      country: input.country ?? null,
    })
    .returning();

  const [counted] = await db
    .update(prayers)
    .set({ prayerCount: sql`prayer_count + 1` })
    .where(eq(prayers.id, input.prayerId))
    .returning({ prayerCount: prayers.prayerCount });

  // Non-blocking — streak and badge awards are best-effort side effects;
  // awaiting them would hang the user's button if either service is slow.
  if (input.userId) {
    updateStreak(input.userId).catch(() => {});
    evaluateBadgesForUser(input.userId).catch(() => {});
  }

  runAfter('notifyPrayerAuthor', () => notifyPrayerAuthor(input.prayerId, counted?.prayerCount === 1));
  if (input.message) {
    runAfter('notifyMessageReceived', () => notifyMessageReceived(interaction.id));
  }

  return interaction;
}

export type AuthorMessage = {
  id: string;
  prayerId: string;
  message: string;
  /** First name, or null when they asked not to be named or were signed out. */
  from: string | null;
  createdAt: Date;
};

/**
 * Messages people left for this author. Scoped to the author in the query, so
 * no caller can show them to anyone else. Leaves out messages the author
 * reported, and older ones saved before contact details were blocked.
 */
export async function getMessagesForAuthor(authorId: string, prayerId?: string): Promise<AuthorMessage[]> {
  return messagesWhere(
    and(eq(prayers.authorId, authorId), prayerId ? eq(prayers.id, prayerId) : undefined)!,
    eq(reports.reporterId, authorId),
  );
}

/** For the holder of a private link. Callers must already have checked its signature. */
export async function getMessagesForPrivatePrayer(prayerId: string): Promise<AuthorMessage[]> {
  if (!hasPrivateLink(prayerId)) return [];
  return messagesWhere(and(eq(prayers.id, prayerId), isNull(prayers.authorId))!, isNull(reports.reporterId));
}

async function messagesWhere(theirs: SQL, reportedByThem: SQL): Promise<AuthorMessage[]> {
  const rows = await db
    .select({
      id: prayerInteractions.id,
      prayerId: prayerInteractions.prayerId,
      message: prayerInteractions.message,
      isAnonymous: prayerInteractions.isAnonymous,
      name: users.name,
      createdAt: prayerInteractions.createdAt,
    })
    .from(prayerInteractions)
    .innerJoin(prayers, eq(prayers.id, prayerInteractions.prayerId))
    .leftJoin(users, eq(users.id, prayerInteractions.userId))
    .where(
      and(
        theirs,
        isNotNull(prayerInteractions.message),
        notExists(
          db
            .select({ id: reports.id })
            .from(reports)
            .where(and(eq(reports.interactionId, prayerInteractions.id), reportedByThem)),
        ),
      ),
    )
    .orderBy(desc(prayerInteractions.createdAt));

  return rows.flatMap(({ message, isAnonymous, name, ...row }) =>
    message && !containsContactDetails(message)
      ? [{ ...row, message, from: isAnonymous ? null : firstName(name) }]
      : [],
  );
}

/** For the admin report queue only. */
export async function getReportedMessage(interactionId: string): Promise<string | null> {
  const [row] = await db
    .select({ message: prayerInteractions.message })
    .from(prayerInteractions)
    .where(eq(prayerInteractions.id, interactionId))
    .limit(1);
  return row?.message ?? null;
}

export async function getInteractionsByUser(userId: string) {
  return db
    .select()
    .from(prayerInteractions)
    .where(eq(prayerInteractions.userId, userId))
    .orderBy(prayerInteractions.createdAt);
}

export async function getPrayersUserPrayedFor(userId: string, limit = 50) {
  const rows = await db
    .select({
      prayer: prayers,
      lastPrayedAt: sql<Date>`max(${prayerInteractions.createdAt})`.as('last_prayed_at'),
    })
    .from(prayerInteractions)
    .innerJoin(prayers, eq(prayers.id, prayerInteractions.prayerId))
    .where(eq(prayerInteractions.userId, userId))
    .groupBy(prayers.id)
    .orderBy(desc(sql`max(${prayerInteractions.createdAt})`))
    .limit(limit);

  // Other people's prayers, bound for the browser: the public shape only.
  return rows.map((r) => ({ ...toPublicPrayer(r.prayer), lastPrayedAt: r.lastPrayedAt }));
}
