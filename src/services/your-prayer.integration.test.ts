/** What the person who asked can do with their own prayer, against real Postgres (Neon branch only). */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { groupMembers, groups, prayers, prayerUpdates, reports, users } from '@/db/schema';

vi.mock('@/services/ai.service', () => ({ moderateContent: vi.fn(), categorizePrayer: vi.fn() }));
vi.mock('@vercel/blob', () => ({ del: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));

import { newPrivatePrayerId } from '@/lib/private-link';
import { deleteUserAccount } from './account.service';
import { deleteGroup } from './group.service';
import { deletePrayer, getPrivatePrayer, getPublicPrayerById, markPrayerAnswered } from './prayer.service';
import { addUpdate, answerPrayer, getLatestUpdate, getUpdates, removeUpdate } from './your-prayer.service';

const people: string[] = [];
const signedOut: string[] = [];
async function user() {
  const id = crypto.randomUUID();
  await db.insert(users).values({ id, name: 'QA', email: `qa-${id}@example.invalid` });
  people.push(id);
  return id;
}
async function prayer(authorId: string | null, extra: Partial<typeof prayers.$inferInsert> = {}) {
  const id = authorId ? crypto.randomUUID() : newPrivatePrayerId();
  await db.insert(prayers).values({ id, authorId, content: 'qa seeded prayer', category: 'other', expiresAt: new Date(Date.now() + 864e5), ...extra });
  if (!authorId) signedOut.push(id);
  return id;
}
afterEach(async () => {
  for (const id of people.splice(0)) await deleteUserAccount(id);
  const ids = signedOut.splice(0);
  if (ids.length) await db.delete(prayers).where(inArray(prayers.id, ids));
});
const statusOf = async (id: string) => (await db.select({ s: prayers.status, t: prayers.testimony }).from(prayers).where(eq(prayers.id, id)))[0];

describe('sharing how you are now', () => {
  it('works for the author only, newest first', async () => {
    const [author, stranger] = [await user(), await user()];
    const id = await prayer(author);
    expect(await addUpdate(id, { userId: stranger }, 'not mine')).toBe(false);
    expect(await addUpdate(id, { privateLink: true }, 'no link for this one')).toBe(false);
    expect(await addUpdate(id, { userId: author }, 'Surgery went well')).toBe(true);
    expect(await addUpdate(id, { userId: author }, 'Home today')).toBe(true);
    expect((await getUpdates([id])).map((u) => u.content)).toEqual(['Home today', 'Surgery went well']);
    expect((await getLatestUpdate(id))?.content).toBe('Home today');
  });

  it('works with a private link, but never on a prayer that belongs to an account', async () => {
    const id = await prayer(null);
    expect(await addUpdate(id, { privateLink: true }, 'Still waiting')).toBe(true);
    expect(await addUpdate(id, { userId: await user() }, 'not mine')).toBe(false);
  });

  it('can be taken back by its author only, and goes away with the prayer', async () => {
    const [author, stranger] = [await user(), await user()];
    const id = await prayer(author);
    await addUpdate(id, { userId: author }, 'one');
    const [{ id: update }] = await getUpdates([id]);
    expect(await removeUpdate(update, id, { userId: stranger })).toBe(false);
    expect(await removeUpdate(update, await prayer(stranger), { userId: stranger })).toBe(false); // their own prayer, someone else's update
    expect(await removeUpdate(update, id, { userId: author })).toBe(true);
    await addUpdate(id, { userId: author }, 'two');
    expect(await deletePrayer(id, author)).toBe(true);
    expect(await db.select().from(prayerUpdates).where(eq(prayerUpdates.prayerId, id))).toEqual([]);
  });
});

describe('it was answered', () => {
  it('works for the author and for the holder of a private link, and nobody else', async () => {
    const [author, stranger] = [await user(), await user()];
    const [mine, linked] = [await prayer(author), await prayer(null)];
    expect(await answerPrayer(mine, { userId: stranger }, 'no')).toBe(false);
    expect(await statusOf(mine)).toEqual({ s: 'active', t: null });
    expect(await answerPrayer(mine, { userId: author }, 'She is well')).toBe(true);
    expect(await statusOf(mine)).toEqual({ s: 'answered', t: 'She is well' });
    expect(await answerPrayer(linked, { privateLink: true }, null)).toBe(true);
    expect(await getPrivatePrayer(linked)).toMatchObject({ status: 'answered', isPublic: true });
  });

  it('cannot bring back a prayer moderators removed', async () => {
    const author = await user();
    const id = await prayer(author, { status: 'expired' });
    const [report] = await db.insert(reports).values({ prayerId: id, reporterId: author, reason: 'other', status: 'reviewed' }).returning({ id: reports.id });
    expect(await answerPrayer(id, { userId: author }, 'back')).toBe(false);
    expect(await addUpdate(id, { userId: author }, 'back')).toBe(false);
    await db.delete(reports).where(eq(reports.id, report.id));
  });
});

describe('a prayer shared only with a group', () => {
  it('takes no public updates, and never becomes public when the group is deleted', async () => {
    const [owner, member] = [await user(), await user()];
    const [group] = await db.insert(groups).values({ name: 'QA group', createdBy: owner, inviteCode: crypto.randomUUID().slice(0, 12) }).returning({ id: groups.id });
    await db.insert(groupMembers).values([{ groupId: group.id, userId: owner, role: 'owner' }, { groupId: group.id, userId: member, role: 'member' }]);
    const [open, answered] = [await prayer(member, { groupId: group.id }), await prayer(member, { groupId: group.id, status: 'answered' })];
    expect(await addUpdate(open, { userId: member }, 'hello')).toBe(false);
    await deleteGroup(group.id, owner);
    for (const id of [open, answered]) {
      expect(await markPrayerAnswered(id, member, 'from a group wall left open')).toBeNull();
      expect(await getPublicPrayerById(id)).toBeNull();
      expect(await statusOf(id)).toMatchObject({ s: 'expired' }); // still theirs, in My Prayers
    }
  });
});
