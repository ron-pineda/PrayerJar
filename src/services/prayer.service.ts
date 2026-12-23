import { hasPrivateLink, newPrivatePrayerId } from '@/lib/private-link';
import { db } from '@/db';
import { prayers, prayerInteractions, reports, users, notifications, type CategoryValue } from '@/db/schema';
import { eq, and, or, sql, gt, desc, isNull, isNotNull, ne, notInArray, inArray, type SQL } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { addDays } from 'date-fns';
import { categorizePrayer, moderateContent } from './ai.service';
import { logModerationRejection } from './moderation-log.service';
import { notRemovedByModeration } from './public-visibility';
import { deletePrayerMedia, type PrayerMediaRow } from './blob-cleanup';
import { toPublicPrayer } from '@/lib/public-prayer';
import { notifyAdmins } from '@/lib/admin-notify';

export type CreatePrayerInput = {
  /** The caller will give a signed-out author their private link. */
  privateLink?: boolean;
  content: string;
  isAnonymous: boolean;
  isUrgent: boolean;
  authorId: string | null;
  /** What the person picked. Leave out to let the AI choose. */
  category?: CategoryValue;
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
      ...(input.privateLink && !input.authorId ? { id: newPrivatePrayerId() } : {}),
      content: input.content,
      isAnonymous: input.isAnonymous,
      isUrgent: input.isUrgent,
      authorId: input.authorId,
      imageUrl: input.imageUrl ?? null,
      audioUrl: input.audioUrl ?? null,
      // The person's own choice always beats the AI's guess (pj-s28-23).
      category: input.category ?? categorization.category,
      tags: categorization.tags,
      suggestedVerse: categorization.verse,
      expiresAt: addDays(new Date(), 30),
    })
    .returning();

  // Safe to post, but the person may be in danger. Rejected prayers already
  // alert admins through logModerationRejection; posted ones never did.
  if (moderation.selfHarm) {
    notifyAdmins({
      subject: '[URGENT] A posted prayer may be from someone in crisis',
      body: 'The automatic check flagged a prayer that was posted. The person was shown crisis help.',
      link: `https://prayerjar.org/p/${prayer.id}`,
    }).catch(() => {});
  }

  return { ...prayer, selfHarm: moderation.selfHarm };
}

function prayableConditions(category: CategoryValue | 'any', urgentOnly: boolean): SQL[] {
  // `status` decides wall visibility. Auto-expiry is suspended (pj-s26-13),
  // so expiresAt must not hide an active prayer (pj-s28-07). Content removed
  // by moderation stays off the wall even if its status says active
  // (pj-s28-17).
  const conditions = [
    eq(prayers.status, 'active'),
    isNull(prayers.groupId),
    notRemovedByModeration,
  ];

  if (category !== 'any') conditions.push(eq(prayers.category, category));
  if (urgentOnly) conditions.push(eq(prayers.isUrgent, true));
  return conditions;
}

/**
 * Has this user prayed for at least one matching prayer that isn't their own?
 * When getRandomPrayer finds nothing, this tells "you have prayed for everyone"
 * apart from "nobody else has posted here" (pj-s28-24).
 */
export async function hasPrayedForOthers(category: CategoryValue | 'any', urgentOnly: boolean, userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: prayers.id })
    .from(prayers)
    .innerJoin(prayerInteractions, eq(prayerInteractions.prayerId, prayers.id))
    .where(
      and(
        ...prayableConditions(category, urgentOnly),
        eq(prayerInteractions.userId, userId),
        or(isNull(prayers.authorId), ne(prayers.authorId, userId))
      )
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * The next person to pray for: whoever has been prayed for least, at random
 * among ties, so nobody is left waiting. `excludeIds` are prayers a visitor
 * has just prayed for; without it a signed-out visitor would keep getting the
 * same one until its count caught up.
 */
export async function getRandomPrayer(
  category: CategoryValue | 'any',
  urgentOnly = false,
  excludeUserId?: string | null,
  excludeIds: string[] = [],
) {
  const conditions = prayableConditions(category, urgentOnly);
  if (excludeIds.length > 0) conditions.push(notInArray(prayers.id, excludeIds));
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
    .orderBy(prayers.prayerCount, sql`RANDOM()`)
    .limit(1);

  return results[0] ?? null;
}

/**
 * Unfiltered read. For callers that must see any prayer: the admin report
 * queue and the user's own journal. Public pages use getPublicPrayerById.
 */
export async function getPrayerById(id: string) {
  const results = await db.select().from(prayers).where(eq(prayers.id, id)).limit(1);
  return results[0] ?? null;
}

/**
 * The read behind every public single-prayer surface: /p/[id] and its
 * metadata, the OG image routes, and GET /api/v1/prayers/[id].
 *
 * Not found unless all three hold:
 *   - status is active or answered (expired covers both an author's own
 *     expiry and moderation removal),
 *   - groupId is null: group prayers are for members only (pj-s28-14),
 *   - no "Remove Content" report exists (pj-s28-15). Before pj-s28-10 an
 *     author could renew or answer removed content back to active/answered,
 *     so status alone does not prove it was not removed.
 * Authors still see their own prayers in /my-prayers (getPrayersByAuthor).
 */
export async function getPublicPrayerById(id: string) {
  const results = await db
    .select()
    .from(prayers)
    .where(
      and(
        eq(prayers.id, id),
        inArray(prayers.status, ['active', 'answered']),
        isNull(prayers.groupId),
        notRemovedByModeration
      )
    )
    .limit(1);
  return results[0] ?? null;
}

export async function getPrayersByAuthor(authorId: string) {
  return db
    .select()
    .from(prayers)
    .where(eq(prayers.authorId, authorId))
    .orderBy(prayers.createdAt);
}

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

/** A non-empty statement list, the shape db.batch requires. */
export type BatchList = [BatchItem<'pg'>, ...BatchItem<'pg'>[]];

/**
 * Statements that clear every row blocking deletion of the given prayers
 * (pj-s28-12). Run them before the DELETE on prayers, in the same db.batch.
 *
 * The 0000 migration created four references as ON DELETE NO ACTION:
 *   notifications.related_prayer_id, notifications.related_interaction_id,
 *   reports.prayer_id, reports.interaction_id.
 * The prayer's interactions cascade away with it, so rows pointing at
 * *those* interactions block the delete as well. Every other reference to
 * prayers is CASCADE or SET NULL and needs nothing here (account.service
 * has a test that fails if that stops being true).
 *
 * - Notifications are deleted: one about a deleted prayer has nothing to open.
 * - Reports are kept and only unlinked. A report is the moderation record
 *   (reporter, reason, outcome); both columns are nullable, and the admin
 *   queue already renders a report whose prayer is gone as "reason only".
 *
 * `prayerIds` is a subquery selecting prayer ids. Callers scope it (author
 * check, one user's prayers), so the cleanup touches nothing outside the
 * set the final DELETE removes.
 */
export function prayerDeletionCleanup(prayerIds: SQL): BatchItem<'pg'>[] {
  const interactionIds = db
    .select({ id: prayerInteractions.id })
    .from(prayerInteractions)
    .where(inArray(prayerInteractions.prayerId, prayerIds));

  return [
    db
      .delete(notifications)
      .where(
        or(
          inArray(notifications.relatedPrayerId, prayerIds),
          inArray(notifications.relatedInteractionId, interactionIds)
        )
      ),
    db
      .update(reports)
      .set({ interactionId: null })
      .where(inArray(reports.interactionId, interactionIds)),
    db
      .update(reports)
      .set({ prayerId: null })
      .where(inArray(reports.prayerId, prayerIds)),
  ];
}

/**
 * Delete a prayer its author owns, together with the rows that would
 * otherwise make Postgres refuse the delete (see prayerDeletionCleanup).
 *
 * One db.batch, which neon-http sends as a single non-interactive
 * transaction: everything is applied or nothing is. Every statement is
 * scoped to "this id AND this author", so a non-owner's call changes no
 * rows and returns false.
 *
 * After the batch succeeds, the deleted row's photo, audio and video are
 * removed from Vercel Blob (pj-s28-08). The URLs come from the DELETE's own
 * RETURNING, so only media of a row this author actually deleted is touched.
 */
export async function deletePrayer(id: string, authorId: string): Promise<boolean> {
  return deletePrayerWhere(and(eq(prayers.id, id), eq(prayers.authorId, authorId))!);
}

async function deletePrayerWhere(owned: SQL): Promise<boolean> {
  const results = await db.batch([
    ...prayerDeletionCleanup(sql`(select ${prayers.id} from ${prayers} where ${owned})`),
    db
      .delete(prayers)
      .where(owned)
      .returning({
        id: prayers.id,
        imageUrl: prayers.imageUrl,
        audioUrl: prayers.audioUrl,
        videoUrl: prayers.videoUrl,
      }),
  ] as unknown as BatchList);

  const deleted = (results[results.length - 1] ?? []) as ({ id: string } & PrayerMediaRow)[];
  if (deleted.length === 0) return false;

  await deletePrayerMedia(deleted);
  return true;
}

/** Callers must already have checked the private link's signature. */
const heldByPrivateLink = (id: string) =>
  and(eq(prayers.id, id), isNull(prayers.authorId), isNull(prayers.groupId), sql`${hasPrivateLink(id)}`)!;

/** What the holder of a private link sees, even after it leaves the public pages. */
export async function getPrivatePrayer(id: string) {
  const [row] = await db
    .select({
      id: prayers.id,
      content: prayers.content,
      prayerCount: prayers.prayerCount,
      isPublic: sql<boolean>`${prayers.status} in ('active', 'answered') and ${notRemovedByModeration}`,
    })
    .from(prayers)
    .where(heldByPrivateLink(id))
    .limit(1);
  return row ?? null;
}

export async function deletePrivatePrayer(id: string): Promise<boolean> {
  return deletePrayerWhere(heldByPrivateLink(id));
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
  // Praise wall: hide anything moderation removed (pj-s28-15).
  const conditions = [eq(prayers.status, 'answered'), isNull(prayers.groupId), notRemovedByModeration];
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
  // Same wall visibility as getRandomPrayer (pj-s28-07, pj-s28-17).
  const conditions = [
    eq(prayers.status, 'active'),
    isNull(prayers.groupId),
    notRemovedByModeration,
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
    .orderBy(desc(prayers.createdAt))
    .limit(limit)
    .offset(offset);
}

export async function getAnsweredPrayersFiltered(
  period: 'week' | 'month' | 'all',
  category?: CategoryValue,
) {
  // Praise wall: hide anything moderation removed (pj-s28-15).
  const conditions = [eq(prayers.status, 'answered'), isNull(prayers.groupId), notRemovedByModeration];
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

  const rows = await db
    .select()
    .from(prayers)
    .where(and(...conditions))
    .orderBy(desc(prayers.answeredAt));

  // The praise wall hands these rows to a client component and returns them
  // from a server action, so they must be the public shape: no authorId, no
  // coordinates (pj-s28-17).
  return rows.map(toPublicPrayer);
}


export async function getTestimonyById(prayerId: string) {
  const [row] = await db
    .select({
      id: prayers.id,
      content: prayers.content,
      testimonyStory: prayers.testimonyStory,
      answeredAt: prayers.answeredAt,
      category: prayers.category,
      isAnonymous: prayers.isAnonymous,
      authorId: prayers.authorId,
      videoUrl: prayers.videoUrl,
    })
    .from(prayers)
    // Group prayers are members-only (pj-s28-14). answeredAt alone is not
    // enough: "Remove Content" sets status 'expired' but leaves answeredAt,
    // so removed testimonies stayed readable here (pj-s28-15).
    .where(
      and(
        eq(prayers.id, prayerId),
        isNotNull(prayers.answeredAt),
        eq(prayers.status, 'answered'),
        isNull(prayers.groupId),
        notRemovedByModeration
      )
    )
    .limit(1);

  if (!row) return null;

  const { authorId, ...prayer } = row;

  // An anonymous prayer has no public author: the page and its share metadata
  // must not show "Shared by {first name}", so the user is never even looked
  // up (pj-s28-17). authorId itself never leaves this function.
  let author: { name: string | null; createdAt: Date } | null = null;
  if (authorId && !row.isAnonymous) {
    const [user] = await db
      .select({ name: users.name, createdAt: users.createdAt })
      .from(users)
      .where(eq(users.id, authorId))
      .limit(1);
    if (user) {
      author = { name: user.name ? user.name.split(' ')[0] : null, createdAt: user.createdAt };
    }
  }

  return { prayer, author };
}
