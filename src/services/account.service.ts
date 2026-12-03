import { db } from '@/db';
import {
  users,
  prayers,
  prayerInteractions,
  notifications,
  reports,
  salvationDecisions,
  prayerFlags,
  testimonyApprovals,
  pastoralNotes,
  prayerAssignments,
  events,
  eventLicenses,
  eventPrayers,
  churchLegalAcceptances,
  churches,
  churchMembers,
  groups,
  groupMembers,
} from '@/db/schema';
import { eq, or, inArray, sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { prayerDeletionCleanup, type BatchList } from './prayer.service';
import { deletePrayerMedia, type PrayerMediaRow } from './blob-cleanup';

/**
 * Every statement deleteUserAccount sends, in order (pj-s28-13).
 *
 * The settings dialog promises the user that deleting the account removes
 * "all your prayer requests, messages, and activity". The old route ran a
 * bare `DELETE FROM users`, which Postgres refused for nearly every real
 * account: prayers.author_id, prayer_interactions.user_id and
 * reports.reporter_id are ON DELETE NO ACTION.
 *
 * References to users.id fall into three groups. account.service.test.ts reads
 * the schema and fails if a new reference appears that none of them covers.
 *
 * 1. ON DELETE CASCADE, left to Postgres: accounts, sessions (Auth.js),
 *    notifications, badges, saved churches, push subscriptions, adoptions,
 *    chains, partnerships, api keys, subscriptions, ...
 * 2. ON DELETE SET NULL on a nullable column, left to Postgres: feedback,
 *    donations, moderation logs, audit events, ...
 * 3. Handled here: NO ACTION references, SET NULL on a NOT NULL column, and
 *    cascades that would do harm (see groups and churches below).
 */
export function accountDeletionStatements(userId: string): BatchList {
  return buildAccountDeletion(userId).statements;
}

function buildAccountDeletion(userId: string): { statements: BatchList; prayerDeleteIndex: number } {
  // Groups this user created where nobody else is a member. groups.created_by
  // cascades, and prayers.group_id is SET NULL, so when the group goes, any
  // prayer still in it would turn into a public prayer. Those prayers are
  // deleted rather than published.
  const deadGroupIds = sql`(select ${groups.id} from ${groups} where ${groups.createdBy} = ${userId} and not exists (select 1 from ${groupMembers} where ${groupMembers.groupId} = ${groups.id} and ${groupMembers.userId} <> ${userId}))`;

  // The prayers to delete: everything the user wrote, plus whatever is left
  // in a group that dies with them.
  const doomedPrayerIds = sql`(select ${prayers.id} from ${prayers} where ${prayers.authorId} = ${userId} or ${prayers.groupId} in ${deadGroupIds})`;

  // The user's prayers on other people's requests.
  const ownInteractionIds = db
    .select({ id: prayerInteractions.id })
    .from(prayerInteractions)
    .where(eq(prayerInteractions.userId, userId));

  const prayerCleanup = prayerDeletionCleanup(doomedPrayerIds);

  const statements: BatchItem<'pg'>[] = [
    // --- Prayers (reuses the pj-s28-12 cleanup) ---
    ...prayerCleanup,
    // RETURNING the media URLs so deleteUserAccount can remove the files from
    // Vercel Blob once the batch has committed (pj-s28-08).
    db
      .delete(prayers)
      .where(inArray(prayers.id, doomedPrayerIds))
      .returning({ imageUrl: prayers.imageUrl, audioUrl: prayers.audioUrl, videoUrl: prayers.videoUrl }),

    // --- Interactions on other people's prayers ---
    db.delete(notifications).where(inArray(notifications.relatedInteractionId, ownInteractionIds)),
    db.update(reports).set({ interactionId: null }).where(inArray(reports.interactionId, ownInteractionIds)),
    db.delete(prayerInteractions).where(eq(prayerInteractions.userId, userId)),

    // --- Records about other content that only name the user: unlink ---
    // A report stays as moderation history; the reporter becomes anonymous.
    db.update(reports).set({ reporterId: null }).where(eq(reports.reporterId, userId)),
    db.update(prayerFlags).set({ reviewedBy: null }).where(eq(prayerFlags.reviewedBy, userId)),
    db.update(testimonyApprovals).set({ reviewedBy: null }).where(eq(testimonyApprovals.reviewedBy, userId)),
    db.update(eventPrayers).set({ moderatedBy: null }).where(eq(eventPrayers.moderatedBy, userId)),
    // event_licenses.user_id cascades, but events.event_license_id is NO
    // ACTION, so an event using one of the user's licenses would block it.
    db
      .update(events)
      .set({ eventLicenseId: null })
      .where(
        inArray(
          events.eventLicenseId,
          db.select({ id: eventLicenses.id }).from(eventLicenses).where(eq(eventLicenses.userId, userId))
        )
      ),

    // --- The user's own activity, NOT NULL columns: delete ---
    // salvation_decisions.user_id is nullable, but the row holds the name the
    // user gave, so it is the user's data and goes with the account.
    db.delete(salvationDecisions).where(eq(salvationDecisions.userId, userId)),
    db.delete(testimonyApprovals).where(eq(testimonyApprovals.submittedBy, userId)),
    db.delete(pastoralNotes).where(eq(pastoralNotes.authorId, userId)),
    db
      .delete(prayerAssignments)
      .where(or(eq(prayerAssignments.assignedTo, userId), eq(prayerAssignments.assignedBy, userId))),
    db.delete(events).where(eq(events.createdBy, userId)),
    // Declared ON DELETE SET NULL, but user_id is NOT NULL, so Postgres would
    // reject the user delete. The acceptance rows have to go.
    db.delete(churchLegalAcceptances).where(eq(churchLegalAcceptances.userId, userId)),

    // --- Groups the user created that still have members: hand them over ---
    // Without this, groups.created_by would cascade the group away and set
    // every member's group prayer public. The earliest-joined other member
    // becomes owner.
    db
      .update(groupMembers)
      .set({ role: 'owner' })
      .where(
        inArray(
          groupMembers.id,
          sql`(select distinct on (${groupMembers.groupId}) ${groupMembers.id} from ${groupMembers} where ${groupMembers.userId} <> ${userId} and ${groupMembers.groupId} in (select ${groups.id} from ${groups} where ${groups.createdBy} = ${userId}) order by ${groupMembers.groupId}, ${groupMembers.joinedAt}, ${groupMembers.id})`
        )
      ),
    db
      .update(groups)
      .set({
        createdBy: sql`(select ${groupMembers.userId} from ${groupMembers} where ${groupMembers.groupId} = ${groups.id} and ${groupMembers.userId} <> ${userId} order by ${groupMembers.joinedAt}, ${groupMembers.id} limit 1)`,
      })
      .where(
        sql`${groups.createdBy} = ${userId} and exists (select 1 from ${groupMembers} where ${groupMembers.groupId} = ${groups.id} and ${groupMembers.userId} <> ${userId})`
      ),

    // --- Churches the user created: hand over to another admin or pastor ---
    // churches.created_by cascades, which would delete the whole church for
    // every member. When another admin (else pastor) exists, they become the
    // creator. A church with no other admin or pastor is still deleted by the
    // cascade; the church platform is frozen, so this does not block.
    db
      .update(churches)
      .set({
        createdBy: sql`(select ${churchMembers.userId} from ${churchMembers} where ${churchMembers.churchId} = ${churches.id} and ${churchMembers.userId} <> ${userId} and ${churchMembers.role} in ('admin', 'pastor') order by (${churchMembers.role} = 'admin') desc, ${churchMembers.joinedAt}, ${churchMembers.id} limit 1)`,
      })
      .where(
        sql`${churches.createdBy} = ${userId} and exists (select 1 from ${churchMembers} where ${churchMembers.churchId} = ${churches.id} and ${churchMembers.userId} <> ${userId} and ${churchMembers.role} in ('admin', 'pastor'))`
      ),
    // Membership rows (cascade would remove them too; explicit for clarity).
    // A sole church admin is not blocked: the row simply goes.
    db.delete(churchMembers).where(eq(churchMembers.userId, userId)),

    // --- Finally the user. Everything in group 1 and 2 above follows. ---
    db.delete(users).where(eq(users.id, userId)).returning({ id: users.id }),
  ];

  return { statements: statements as unknown as BatchList, prayerDeleteIndex: prayerCleanup.length };
}

/**
 * Permanently delete a user and their data (pj-s28-13).
 *
 * One db.batch, which neon-http sends as a single non-interactive
 * transaction: if any statement fails, nothing is deleted. Returns false
 * when there was no such user.
 *
 * After the batch commits, the photos, audio and video of the prayers it
 * deleted are removed from Vercel Blob, best effort (pj-s28-08).
 */
export async function deleteUserAccount(userId: string): Promise<boolean> {
  const { statements, prayerDeleteIndex } = buildAccountDeletion(userId);
  const results = await db.batch(statements);
  const deleted = results[results.length - 1] as { id: string }[];
  if (deleted.length === 0) return false;

  await deletePrayerMedia((results[prayerDeleteIndex] ?? []) as PrayerMediaRow[]);
  return true;
}
