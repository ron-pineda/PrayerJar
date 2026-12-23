import { db } from '@/db';
import { prayers, prayerInteractions, churchMembers, churches } from '@/db/schema';
import { eq, and, gt, or, isNull, ne, sql, count, desc, inArray } from 'drizzle-orm';
import { notRemovedByModeration } from './public-visibility';

// Count of interactions on the user's prayers in the last 7 days
export async function getPrayedForMeCount(userId: string): Promise<number> {
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

  const userPrayers = db
    .select({ id: prayers.id })
    .from(prayers)
    .where(eq(prayers.authorId, userId));

  const [row] = await db
    .select({ count: count() })
    .from(prayerInteractions)
    .where(
      and(
        // interaction is on one of the user's prayers
        inArray(prayerInteractions.prayerId, userPrayers),
        gt(prayerInteractions.createdAt, sevenDaysAgo),
      ),
    );

  return Number(row?.count ?? 0);
}

// Count of user's active prayers. `status` alone decides this: auto-expiry is
// suspended (pj-s26-13), so expiresAt must not hide an active prayer
// (pj-s28-07). The "expiring soon" count was removed for the same reason.
export async function getActivePrayerCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ count: count() })
    .from(prayers)
    .where(
      and(
        eq(prayers.authorId, userId),
        eq(prayers.status, 'active'),
      ),
    );

  return Number(row?.count ?? 0);
}

// One random community prayer (excluding user's own) for the action card
export async function getCommunityPrayerSnippet(userId: string): Promise<{ id: string; content: string } | null> {
  const results = await db
    .select({ id: prayers.id, content: prayers.content })
    .from(prayers)
    .where(
      and(
        eq(prayers.status, 'active'),
        isNull(prayers.groupId),
        isNull(prayers.churchId),
        // Removed by moderation stays off the homepage card (pj-s28-17).
        notRemovedByModeration,
        // authorId is nullable — NULL != x evaluates to NULL in SQL, so we must
        // explicitly allow anonymous (NULL-authored) prayers through.
        or(isNull(prayers.authorId), ne(prayers.authorId, userId))!,
      ),
    )
    .orderBy(sql`RANDOM()`)
    .limit(1);

  return results[0] ?? null;
}

export async function getMyIntercessionsCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ count: count() })
    .from(prayerInteractions)
    .where(eq(prayerInteractions.userId, userId));
  return Number(row?.count ?? 0);
}

export async function getMyAnsweredCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ count: count() })
    .from(prayers)
    .where(and(eq(prayers.authorId, userId), eq(prayers.status, 'answered')));
  return Number(row?.count ?? 0);
}

export async function getUserChurch(userId: string): Promise<{ slug: string; name: string } | null> {
  const rows = await db
    .select({ slug: churches.slug, name: churches.name })
    .from(churchMembers)
    .innerJoin(churches, eq(churchMembers.churchId, churches.id))
    .where(eq(churchMembers.userId, userId))
    .orderBy(churchMembers.joinedAt)
    .limit(1);
  return rows[0] ?? null;
}

export async function getHomepageData(userId: string) {
  const [
    prayedForMeCount,
    activePrayerCount,
    communityPrayer,
    myIntercessionsCount,
    myAnsweredCount,
    church,
  ] = await Promise.all([
    getPrayedForMeCount(userId),
    getActivePrayerCount(userId),
    getCommunityPrayerSnippet(userId),
    getMyIntercessionsCount(userId),
    getMyAnsweredCount(userId),
    getUserChurch(userId),
  ]);
  return {
    prayedForMeCount,
    activePrayerCount,
    communityPrayer,
    myIntercessionsCount,
    myAnsweredCount,
    church,
  };
}

/**
 * One number per prayer in the jar: how many people have prayed for it. Never
 * includes the words, because the home page is open to search engines.
 * Same rules as /pray, so the lights match what a visitor can pray for.
 */
export async function getJar(limit: number): Promise<{ lights: number[]; total: number; waiting: number }> {
  const inJar = and(eq(prayers.status, 'active'), isNull(prayers.groupId), notRemovedByModeration);
  const [lights, [counts]] = await Promise.all([
    db.select({ n: prayers.prayerCount }).from(prayers).where(inJar).orderBy(desc(prayers.createdAt)).limit(limit),
    db
      .select({ total: count(), waiting: sql<number>`count(*) filter (where ${prayers.prayerCount} = 0)` })
      .from(prayers)
      .where(inJar),
  ]);
  return { lights: lights.map((l) => l.n), total: Number(counts?.total ?? 0), waiting: Number(counts?.waiting ?? 0) };
}
