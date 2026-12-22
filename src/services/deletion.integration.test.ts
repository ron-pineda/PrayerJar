/**
 * Runs the deletion and public-visibility paths against real Postgres
 * (pj-s28-05). Seeds its own users and removes everything it created.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  users, prayers, prayerInteractions, notifications, reports, groups, groupMembers,
  churches, churchMembers, events, eventLicenses, eventPrayers, prayerFlags, testimonyApprovals,
  pastoralNotes, prayerAssignments, churchLegalAcceptances, salvationDecisions,
} from '@/db/schema';

vi.mock('@/services/ai.service', () => ({ moderateContent: vi.fn(), categorizePrayer: vi.fn() }));
vi.mock('@vercel/blob', () => ({ del: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));

import {
  deletePrayer, getPublicPrayerById, getTestimonyById, markPrayerAnswered, renewPrayer,
} from '@/services/prayer.service';
import { accountDeletionStatements, deleteUserAccount } from '@/services/account.service';

const future = () => new Date(Date.now() + 30 * 86_400_000);
const uid = () => crypto.randomUUID();

const seededUsers: string[] = [];
const seededReports: string[] = [];

async function user(name = 'Qa Tester') {
  const id = uid();
  await db.insert(users).values({ id, name, email: `qa-${id}@example.invalid` });
  seededUsers.push(id);
  return id;
}
async function prayer(authorId: string | null, extra: Partial<typeof prayers.$inferInsert> = {}) {
  const [row] = await db
    .insert(prayers)
    .values({ authorId, content: 'qa seeded prayer', category: 'other', expiresAt: future(), ...extra })
    .returning({ id: prayers.id });
  return row.id;
}
async function interaction(prayerId: string, userId: string) {
  const [row] = await db.insert(prayerInteractions).values({ prayerId, userId, message: 'qa' }).returning({ id: prayerInteractions.id });
  return row.id;
}
async function report(v: Partial<typeof reports.$inferInsert>) {
  const [row] = await db.insert(reports).values({ reason: 'qa', ...v }).returning({ id: reports.id });
  seededReports.push(row.id);
  return row.id;
}
async function group(createdBy: string, members: [string, 'owner' | 'member', number][]) {
  const id = uid();
  await db.insert(groups).values({ id, name: 'qa group', createdBy, inviteCode: id });
  for (const [userId, role, day] of members) {
    await db.insert(groupMembers).values({ groupId: id, userId, role, joinedAt: new Date(Date.UTC(2026, 0, day)) });
  }
  return id;
}
async function church(createdBy: string, members: [string, 'admin' | 'pastor' | 'member'][]) {
  const id = uid();
  await db.insert(churches).values({ id, slug: `qa-${id}`, name: 'qa church', createdBy });
  for (const [userId, role] of members) await db.insert(churchMembers).values({ churchId: id, userId, role });
  return id;
}
const exists = async (id: string) => (await db.select({ id: users.id }).from(users).where(eq(users.id, id))).length === 1;
const prayerExists = async (id: string) => (await db.select({ id: prayers.id }).from(prayers).where(eq(prayers.id, id))).length === 1;

afterEach(async () => {
  for (const id of seededUsers.splice(0)) await deleteUserAccount(id);
  const ids = seededReports.splice(0);
  if (ids.length) await db.delete(reports).where(inArray(reports.id, ids));
});

describe('deletePrayer on real Postgres', () => {
  it('deletes a prayer others prayed for and keeps unlinked reports', async () => {
    const [author, other] = [await user(), await user()];
    const p = await prayer(author);
    const i = await interaction(p, other);
    await db.insert(notifications).values([
      { userId: author, type: 'someone_prayed', relatedPrayerId: p },
      { userId: author, type: 'message_received', relatedInteractionId: i },
    ]);
    const [r1, r2] = [await report({ prayerId: p, reporterId: other }), await report({ interactionId: i, reporterId: author })];

    expect(await deletePrayer(p, other)).toBe(false);
    expect(await prayerExists(p)).toBe(true);
    expect(await db.select().from(notifications).where(eq(notifications.userId, author))).toHaveLength(2);

    expect(await deletePrayer(p, author)).toBe(true);
    expect(await prayerExists(p)).toBe(false);
    const kept = await db.select().from(reports).where(inArray(reports.id, [r1, r2]));
    expect(kept.map((r) => [r.prayerId, r.interactionId])).toEqual([[null, null], [null, null]]);
  });
});

describe('deleteUserAccount on real Postgres', () => {
  it('removes a user with prayers, interactions, reports and notifications', async () => {
    const [gone, other] = [await user(), await user()];
    const own = await prayer(gone);
    const theirs = await prayer(other);
    await interaction(own, other);
    const i = await interaction(theirs, gone);
    await db.insert(notifications).values({ userId: other, type: 'someone_prayed', relatedPrayerId: theirs, relatedInteractionId: i });
    const r = await report({ prayerId: theirs, reporterId: gone });
    await db.insert(salvationDecisions).values({ userId: gone, name: 'qa' });

    expect(await deleteUserAccount(gone)).toBe(true);
    expect(await exists(gone)).toBe(false);
    expect(await prayerExists(own)).toBe(false);
    expect(await prayerExists(theirs)).toBe(true);
    expect(await db.select().from(prayerInteractions).where(eq(prayerInteractions.prayerId, theirs))).toHaveLength(0);
    expect((await db.select().from(reports).where(eq(reports.id, r)))[0].reporterId).toBeNull();
  });

  it('hands a shared group to the earliest member and deletes a solo one with its prayers', async () => {
    const [gone, first, second] = [await user(), await user(), await user()];
    const shared = await group(gone, [[gone, 'owner', 1], [second, 'member', 9], [first, 'member', 5]]);
    const solo = await group(gone, [[gone, 'owner', 1]]);
    const keep = await prayer(second, { groupId: shared });
    const leftBehind = await prayer(second, { groupId: solo });

    expect(await deleteUserAccount(gone)).toBe(true);
    const [g] = await db.select().from(groups).where(eq(groups.id, shared));
    expect(g.createdBy).toBe(first);
    const roles = await db.select().from(groupMembers).where(eq(groupMembers.groupId, shared));
    expect(Object.fromEntries(roles.map((m) => [m.userId, m.role]))).toEqual({ [first]: 'owner', [second]: 'member' });
    expect(await db.select().from(groups).where(eq(groups.id, solo))).toHaveLength(0);
    expect((await db.select().from(prayers).where(eq(prayers.id, keep)))[0].groupId).toBe(shared);
    expect(await prayerExists(leftBehind)).toBe(false);
  });

  it('hands a church to an admin before a pastor, to a pastor otherwise, and deletes a leaderless one', async () => {
    const [gone, pastor, admin] = [await user(), await user(), await user()];
    const a = await church(gone, [[gone, 'admin'], [pastor, 'pastor'], [admin, 'admin']]);
    const b = await church(gone, [[gone, 'admin'], [pastor, 'pastor']]);
    const c = await church(gone, [[gone, 'admin'], [pastor, 'member']]);

    expect(await deleteUserAccount(gone)).toBe(true);
    const rows = await db.select().from(churches).where(inArray(churches.id, [a, b, c]));
    expect(Object.fromEntries(rows.map((r) => [r.id, r.createdBy]))).toEqual({ [a]: admin, [b]: pastor });
  });

  it('clears every church-side reference that would block the delete', async () => {
    const [gone, admin] = [await user(), await user()];
    const ch = await church(admin, [[admin, 'admin'], [gone, 'pastor']]);
    const p = await prayer(admin);
    const [lic] = await db.insert(eventLicenses).values({ userId: gone, stripePaymentIntentId: `qa-${uid()}`, eventName: 'qa', validFrom: new Date(), validUntil: future() }).returning();
    const [ev] = await db.insert(events).values({ churchId: ch, name: 'qa', createdBy: admin, eventLicenseId: lic.id }).returning();
    const [own] = await db.insert(events).values({ churchId: ch, name: 'qa own', createdBy: gone }).returning();
    const [ep] = await db.insert(eventPrayers).values({ eventId: ev.id, churchId: ch, content: 'qa', moderatedBy: gone }).returning();
    await db.insert(prayerFlags).values({ prayerId: p, churchId: ch, reason: 'other', reviewedBy: gone });
    await db.insert(testimonyApprovals).values({ churchId: ch, prayerId: p, submittedBy: admin, reviewedBy: gone, testimony: 'qa' });
    await db.insert(pastoralNotes).values({ churchId: ch, authorId: gone, content: 'qa' });
    await db.insert(prayerAssignments).values({ churchId: ch, prayerId: p, assignedTo: admin, assignedBy: gone });
    await db.insert(churchLegalAcceptances).values({ churchId: ch, userId: gone, documentType: 'terms', documentVersion: 'qa' });

    expect(await deleteUserAccount(gone)).toBe(true);
    expect((await db.select().from(events).where(eq(events.id, ev.id)))[0].eventLicenseId).toBeNull();
    expect(await db.select().from(events).where(eq(events.id, own.id))).toHaveLength(0);
    expect((await db.select().from(eventPrayers).where(eq(eventPrayers.id, ep.id)))[0].moderatedBy).toBeNull();
    expect(await prayerExists(p)).toBe(true);
  });

  it('deletes nothing when a statement in the batch fails', async () => {
    const id = await user();
    const p = await prayer(id);
    const statements = [...accountDeletionStatements(id), db.execute(sql`select 1/0`)];
    await expect(db.batch(statements as unknown as Parameters<typeof db.batch>[0])).rejects.toThrow();
    expect(await exists(id)).toBe(true);
    expect(await prayerExists(p)).toBe(true);
  });
});

describe('public visibility on real Postgres', () => {
  it('hides group and moderation-removed prayers and blocks renew/answer', async () => {
    const author = await user();
    const g = await group(author, [[author, 'owner', 1]]);
    const inGroup = await prayer(author, { groupId: g });
    const removed = await prayer(author);
    const kept = await prayer(author);
    await report({ prayerId: removed, status: 'reviewed' });
    await report({ prayerId: kept, status: 'dismissed' });

    expect(await getPublicPrayerById(inGroup)).toBeNull();
    expect(await getPublicPrayerById(removed)).toBeNull();
    expect((await getPublicPrayerById(kept))?.id).toBe(kept);
    expect(await renewPrayer(removed, author)).toBeNull();
    expect(await markPrayerAnswered(removed, author)).toBeNull();
    expect((await markPrayerAnswered(kept, author))?.status).toBe('answered');
  });

  it('testimony reads hide group and removed prayers and never name an anonymous author', async () => {
    const author = await user('Secretname Person');
    const g = await group(author, [[author, 'owner', 1]]);
    const answered = { status: 'answered', answeredAt: new Date() } as const;
    const anon = await prayer(author, { ...answered, isAnonymous: true });
    const inGroup = await prayer(author, { ...answered, groupId: g });
    const removed = await prayer(author, answered);
    await report({ prayerId: removed, status: 'reviewed' });

    const { GET } = await import('@/app/api/v1/prayers/[id]/testimony/route');
    const get = (id: string) => GET(new Request('http://x') as never, { params: Promise.resolve({ id }) });
    const res = await get(anon);
    expect(res.status).toBe(200);
    expect(await res.text()).not.toContain('Secretname');
    expect((await get(inGroup)).status).toBe(404);
    expect((await get(removed)).status).toBe(404);
    expect(await getTestimonyById(removed)).toBeNull();
  });
});
