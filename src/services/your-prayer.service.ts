import { and, desc, eq, inArray, isNull, type SQL } from 'drizzle-orm';
import { db } from '@/db';
import { prayers, prayerUpdates, type PrayerUpdate } from '@/db/schema';
import { heldByPrivateLink } from './prayer.service';
import { notRemovedByModeration } from './public-visibility';

/**
 * Proof that a prayer is theirs: the account it belongs to, or a private link
 * whose signature the caller has already checked.
 */
export type Owner = { userId: string } | { privateLink: true };

function ownedBy(prayerId: string, owner: Owner): SQL {
  return 'userId' in owner
    ? and(eq(prayers.id, prayerId), eq(prayers.authorId, owner.userId))!
    : heldByPrivateLink(prayerId);
}

/** Updates are public, so a prayer shared only with a group takes none. */
export async function addUpdate(prayerId: string, owner: Owner, content: string): Promise<boolean> {
  const [theirs] = await db
    .select({ id: prayers.id })
    .from(prayers)
    .where(and(ownedBy(prayerId, owner), eq(prayers.status, 'active'), isNull(prayers.groupId), notRemovedByModeration))
    .limit(1);
  if (!theirs) return false;
  await db.insert(prayerUpdates).values({ prayerId, content });
  return true;
}

export async function removeUpdate(updateId: string, prayerId: string, owner: Owner): Promise<boolean> {
  const removed = await db
    .delete(prayerUpdates)
    .where(
      and(
        eq(prayerUpdates.id, updateId),
        inArray(prayerUpdates.prayerId, db.select({ id: prayers.id }).from(prayers).where(ownedBy(prayerId, owner))),
      ),
    )
    .returning({ id: prayerUpdates.id });
  return removed.length > 0;
}

/** Answering puts the prayer on the public wall, so one moderators removed must stay down. */
export async function answerPrayer(
  prayerId: string,
  owner: Owner,
  story: string | null,
  imageUrl?: string | null,
): Promise<boolean> {
  const updated = await db
    .update(prayers)
    .set({ status: 'answered', testimony: story, imageUrl: imageUrl ?? undefined, answeredAt: new Date() })
    .where(and(ownedBy(prayerId, owner), eq(prayers.status, 'active'), notRemovedByModeration))
    .returning({ id: prayers.id });
  return updated.length > 0;
}

/** Newest first. Callers must already be allowed to see these prayers. */
export async function getUpdates(prayerIds: string[]): Promise<PrayerUpdate[]> {
  if (prayerIds.length === 0) return [];
  return db
    .select()
    .from(prayerUpdates)
    .where(inArray(prayerUpdates.prayerId, prayerIds))
    .orderBy(desc(prayerUpdates.createdAt));
}

export async function getLatestUpdate(prayerId: string): Promise<PrayerUpdate | null> {
  const [row] = await db
    .select()
    .from(prayerUpdates)
    .where(eq(prayerUpdates.prayerId, prayerId))
    .orderBy(desc(prayerUpdates.createdAt))
    .limit(1);
  return row ?? null;
}
