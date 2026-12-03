import { db } from '@/db';
import { prayers, prayerInteractions, reports, users, type CategoryValue } from '@/db/schema';
import { eq, and, or, sql, gt, isNull, isNotNull, ne, notInArray } from 'drizzle-orm';
import { addDays } from 'date-fns';
import { categorizePrayer, moderateContent } from './ai.service';
import { logModerationRejection } from './moderation-log.service';

export type CreatePrayerInput = {
  content: string;
  isAnonymous: boolean;
  isUrgent: boolean;
  authorId: string | null;
  imageUrl?: string | null;
  audioUrl?: string | null;
};

export class ModerationError extends Error {
  constructor(
    message: string,
    public readonly selfHarm: boolean = false
  ) {
    super(message);
    this.name = 'ModerationError';
  }
}

export async function createPrayer(input: CreatePrayerInput) {
  const [moderation, categorization] = await Promise.all([
    moderateContent(input.content),
    categorizePrayer(input.content),
  ]);

  if (!moderation.safe) {
    logModerationRejection({
      userId: input.authorId ?? null,
      contentType: 'prayer',
      contentSnippet: input.content,
      category: moderation.selfHarm ? 'selfHarm' : 'other',
      sourceRoute: 'services/prayer.createPrayer',
    }).catch(() => {});
    throw new ModerationError(
      moderation.selfHarm ? 'selfHarm' : 'moderation',
      moderation.selfHarm
    );
  }

  const [prayer] = await db
    .insert(prayers)
    .values({
      content: input.content,
      isAnonymous: input.isAnonymous,
      isUrgent: input.isUrgent,
      authorId: input.authorId,
      imageUrl: input.imageUrl ?? null,
      audioUrl: input.audioUrl ?? null,
      category: categorization.category,
      tags: categorization.tags,
      suggestedVerse: categorization.verse,
      expiresAt: addDays(new Date(), 30),
    })
    .returning();

  return prayer;
}

export async function getRandomPrayer(category: CategoryValue | 'any', urgentOnly = false, excludeUserId?: string | null) {
  // `status` alone decides wall visibility. Auto-expiry is suspended
  // (pj-s26-13), so expiresAt must not hide an active prayer (pj-s28-07).
  const conditions = [
    eq(prayers.status, 'active'),
    isNull(prayers.groupId),
  ];

  if (category !== 'any') conditions.push(eq(prayers.category, category));
  if (urgentOnly) conditions.push(eq(prayers.isUrgent, true));
  // authorId is nullable (anonymous prayers), and `NULL != x` evaluates to NULL
  // not TRUE in SQL — so we must explicitly allow NULL through.
  if (excludeUserId) {
    conditions.push(
      or(isNull(prayers.authorId), ne(prayers.authorId, excludeUserId))!,
    );
    // Also exclude prayers this user has already prayed for — otherwise with
    // a small active set, "Pray for Another" loops back to the same prayer.
    const alreadyPrayed = db
      .select({ id: prayerInteractions.prayerId })
      .from(prayerInteractions)
      .where(eq(prayerInteractions.userId, excludeUserId));
    conditions.push(notInArray(prayers.id, alreadyPrayed));
  }

  const results = await db
    .select()
    .from(prayers)
    .where(and(...conditions))
    .orderBy(sql`RANDOM()`)
    .limit(1);

  return results[0] ?? null;
}

export async function getPrayerById(id: string) {
  const results = await db.select().from(prayers).where(eq(prayers.id, id)).limit(1);
  return results[0] ?? null;
}

export async function getPrayersByAuthor(authorId: string) {
  return db
    .select()
    .from(prayers)
    .where(eq(prayers.authorId, authorId))
    .orderBy(prayers.createdAt);
}

/**
 * NOT EXISTS guard: the prayer has no report an admin actioned with "Remove
 * Content" (that button sets the report to `'reviewed'`; see
 * moderation.service.ts). Added to author-initiated status changes so
 * moderated content cannot go back on the prayer wall or the praise wall
 * (pj-s28-10). Written as raw SQL so it correlates on the row being updated.
 */
const notRemovedByModeration = sql`not exists (select 1 from ${reports} where ${reports.prayerId} = ${prayers.id} and ${reports.status} = 'reviewed')`;

export async function markPrayerAnswered(
  id: string,
  authorId: string,
  testimony?: string,
  imageUrl?: string,
  videoUrl?: string,
  videoDurationSeconds?: number
) {
  const [updated] = await db
    .update(prayers)
    .set({
      status: 'answered',
      testimony: testimony ?? null,
      imageUrl: imageUrl ?? undefined,
      videoUrl: videoUrl ?? undefined,
      videoDurationSeconds: videoDurationSeconds ?? undefined,
      answeredAt: new Date(),
    })
    .where(
      and(
        eq(prayers.id, id),
        eq(prayers.authorId, authorId),
        // Answering puts a prayer on the praise wall, so a prayer moderation
        // removed must not be answerable either. Returns null.
        notRemovedByModeration
      )
    )
    .returning();
  return updated ?? null;
}

export async function updatePrayer(
  id: string,
  authorId: string,
  fields: { content: string; isUrgent: boolean; isAnonymous: boolean },
) {
  const [updated] = await db
    .update(prayers)
    .set(fields)
    .where(and(eq(prayers.id, id), eq(prayers.authorId, authorId)))
    .returning();
  return updated ?? null;
}

export async function deletePrayer(id: string, authorId: string): Promise<boolean> {
  const result = await db
    .delete(prayers)
    .where(and(eq(prayers.id, id), eq(prayers.authorId, authorId)))
    .returning({ id: prayers.id });
  return result.length > 0;
}

/**
 * Renew a prayer for another 30 days.
 *
 * This used to set `expiresAt` only, which meant renewing an already-expired
 * prayer left `status: 'expired'` — the prayer stayed hidden from every wall
 * forever and the button appeared to do nothing. Renewal now restores the
 * prayer to `active` as well.
 *
 * Answered prayers are excluded: they belong on the praise wall, and renewal
 * must never quietly un-answer one. Renewing an answered prayer is a no-op
 * and returns null.
 *
 * Prayers removed by moderation are excluded as well (pj-s28-10). "Remove
 * Content" sets status 'expired', which looks the same as an ordinary expiry,
 * so without this guard an author could renew moderated content back onto
 * the wall. Renewing one returns null.
 */
export async function renewPrayer(id: string, authorId: string) {
  const [updated] = await db
    .update(prayers)
    .set({ expiresAt: addDays(new Date(), 30), status: 'active' })
    .where(
      and(
        eq(prayers.id, id),
        eq(prayers.authorId, authorId),
        ne(prayers.status, 'answered'),
        notRemovedByModeration
      )
    )
    .returning();
  return updated ?? null;
}

export async function expireOverduePrayers() {
  return db
    .update(prayers)
    .set({ status: 'expired' })
    .where(and(eq(prayers.status, 'active'), sql`expires_at < NOW()`))
    .returning();
}

export async function getAnsweredPrayers(category?: CategoryValue) {
  const conditions = [eq(prayers.status, 'answered'), isNull(prayers.groupId)];
  if (category) conditions.push(eq(prayers.category, category));

  return db
    .select()
    .from(prayers)
    .where(and(...conditions))
    .orderBy(prayers.createdAt);
}

export async function searchPrayers(opts: {
  query?: string;
  category?: CategoryValue | 'any';
  urgentOnly?: boolean;
  limit?: number;
  offset?: number;
  excludeUserId?: string | null;
}) {
  const { query, category, urgentOnly, limit = 20, offset = 0, excludeUserId } = opts;
  // `status` alone decides wall visibility — see getRandomPrayer (pj-s28-07).
  const conditions = [
    eq(prayers.status, 'active'),
    isNull(prayers.groupId),
  ];

  if (category && category !== 'any') {
    conditions.push(eq(prayers.category, category as CategoryValue));
  }
  if (urgentOnly) {
    conditions.push(eq(prayers.isUrgent, true));
  }
  if (query && query.trim().length > 0) {
    conditions.push(sql`content ILIKE ${'%' + query.trim() + '%'}`);
  }
  // authorId is nullable — NULL != x evaluates to NULL in SQL, so we must
  // explicitly allow anonymous (NULL-authored) prayers through.
  if (excludeUserId) {
    conditions.push(
      or(isNull(prayers.authorId), ne(prayers.authorId, excludeUserId))!,
    );
  }

  return db
    .select()
    .from(prayers)
    .where(and(...conditions))
    .orderBy(prayers.createdAt)
    .limit(limit)
    .offset(offset);
}

export async function getAnsweredPrayersFiltered(
  period: 'week' | 'month' | 'all',
  category?: CategoryValue,
) {
  const conditions = [eq(prayers.status, 'answered'), isNull(prayers.groupId)];
  if (category) conditions.push(eq(prayers.category, category));

  if (period === 'week') {
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    conditions.push(gt(prayers.answeredAt, weekAgo));
  } else if (period === 'month') {
    const monthAgo = new Date();
    monthAgo.setDate(monthAgo.getDate() - 30);
    conditions.push(gt(prayers.answeredAt, monthAgo));
  }
  // 'all' — no date filter

  return db
    .select()
    .from(prayers)
    .where(and(...conditions))
    .orderBy(prayers.createdAt);
}


export async function getTestimonyById(prayerId: string) {
  const [row] = await db
    .select({
      id: prayers.id,
      content: prayers.content,
      testimonyStory: prayers.testimonyStory,
      answeredAt: prayers.answeredAt,
      category: prayers.category,
      authorId: prayers.authorId,
      videoUrl: prayers.videoUrl,
    })
    .from(prayers)
    .where(and(eq(prayers.id, prayerId), isNotNull(prayers.answeredAt)))
    .limit(1);

  if (!row) return null;

  let author: { name: string | null; createdAt: Date } | null = null;
  if (row.authorId) {
    const [user] = await db
      .select({ name: users.name, createdAt: users.createdAt })
      .from(users)
      .where(eq(users.id, row.authorId))
      .limit(1);
    if (user) {
      author = { name: user.name ? user.name.split(' ')[0] : null, createdAt: user.createdAt };
    }
  }

  return { prayer: { ...row }, author };
}
