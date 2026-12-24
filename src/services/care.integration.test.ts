/** Messages, prayer order and list order against real Postgres (Neon branch only). */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { users, prayers, prayerInteractions, reports, groups } from '@/db/schema';

const h = vi.hoisted(() => ({ moderate: vi.fn().mockResolvedValue({ safe: true, selfHarm: false }) }));
vi.mock('@/services/ai.service', () => ({ moderateContent: h.moderate, categorizePrayer: vi.fn() }));
vi.mock('@vercel/blob', () => ({ del: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('@/services/email.service', () => ({ sendPrayerNotificationEmail: vi.fn().mockResolvedValue(undefined), sendEncouragementEmail: vi.fn().mockResolvedValue(undefined), sendBadgeEmail: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/services/badge.service', () => ({ evaluateBadgesForUser: vi.fn().mockResolvedValue([]), updateStreak: vi.fn().mockResolvedValue(undefined) }));

import { addMessage, getMessagesForAuthor, getMessagesForPrivatePrayer, prayForRequest } from '@/services/interaction.service';
import { deletePrivatePrayer, getAnsweredSky, getPrivatePrayer, getRandomPrayer, searchPrayers } from '@/services/prayer.service';
import { newPrivatePrayerId } from '@/lib/private-link';
import { deleteUserAccount } from '@/services/account.service';

const seeded: string[] = [];
const orphans: string[] = [];
async function user(name: string) {
  const id = crypto.randomUUID();
  await db.insert(users).values({ id, name, email: `qa-${id}@example.invalid` });
  seeded.push(id);
  return id;
}
async function prayer(authorId: string | null, extra: Partial<typeof prayers.$inferInsert> = {}) {
  const [row] = await db.insert(prayers)
    .values({ authorId, content: 'qa seeded prayer', category: 'other', expiresAt: new Date(Date.now() + 864e5), ...extra })
    .returning({ id: prayers.id });
  if (!authorId) orphans.push(row.id);
  return row.id;
}
afterEach(async () => {
  for (const id of seeded.splice(0)) await deleteUserAccount(id);
  const ids = orphans.splice(0);
  if (ids.length) await db.delete(prayers).where(inArray(prayers.id, ids));
});

describe('messages reach the person who asked, and nobody else', () => {
  it('counts one prayer, attaches the message once, and shows it only to the author', async () => {
    const [author, friend, stranger] = [await user('Ann Author'), await user('Fred Friend'), await user('Sam Stranger')];
    const p = await prayer(author);
    const i = await prayForRequest({ prayerId: p, userId: friend, isAnonymous: true });
    const msg = { interactionId: i.id, message: 'Lord, be near Ann.', isAnonymous: false };

    await expect(addMessage({ ...msg, userId: stranger })).rejects.toThrow('not-found');
    await expect(addMessage({ ...msg, userId: null })).rejects.toThrow('not-found');
    await addMessage({ ...msg, userId: friend });
    await expect(addMessage({ ...msg, message: 'again', userId: friend })).rejects.toThrow('not-found');

    expect(await getMessagesForAuthor(author)).toMatchObject([{ prayerId: p, message: 'Lord, be near Ann.', from: 'Fred' }]);
    expect(await getMessagesForAuthor(stranger)).toEqual([]);
    expect(await getMessagesForAuthor(friend)).toEqual([]);
    const [row] = await db.select({ n: prayers.prayerCount }).from(prayers).where(eq(prayers.id, p));
    expect(row.n).toBe(1);
    expect(await db.select().from(prayerInteractions).where(eq(prayerInteractions.prayerId, p))).toHaveLength(1);
  });

  it('hides names when asked, contact details from older messages, and anything reported', async () => {
    const [author, friend] = [await user('Ann'), await user('Fred')];
    const p = await prayer(author);
    const rows = await db.insert(prayerInteractions).values([
      { prayerId: p, userId: friend, isAnonymous: true, message: 'quiet prayer' },
      { prayerId: p, userId: friend, message: 'whatsapp me for help' },
      { prayerId: p, userId: friend, message: 'reported words' },
    ]).returning({ id: prayerInteractions.id });
    await db.insert(reports).values({ reporterId: author, interactionId: rows[2].id, reason: 'harassment' });

    const seen = await getMessagesForAuthor(author);
    expect(seen.map((m) => [m.message, m.from])).toEqual([['quiet prayer', null]]);
    await db.delete(reports).where(eq(reports.interactionId, rows[2].id));
  });
});

describe('a prayer posted signed out', () => {
  it('takes no message, because nobody could read it', async () => {
    const p = await prayer(null);
    const i = await prayForRequest({ prayerId: p, userId: null, isAnonymous: true });
    await expect(addMessage({ interactionId: i.id, userId: null, message: 'Lord, be near.', isAnonymous: true })).rejects.toThrow('not-found');
  });
});

describe('a prayer posted signed out with a private link', () => {
  it('takes a message, shows it only through the link, and hides it once reported', async () => {
    const p = await prayer(null, { id: newPrivatePrayerId() });
    const i = await prayForRequest({ prayerId: p, userId: null, isAnonymous: true });
    await addMessage({ interactionId: i.id, userId: null, message: 'Lord, be near.', isAnonymous: true });
    expect(await getMessagesForPrivatePrayer(p)).toMatchObject([{ message: 'Lord, be near.', from: null }]);
    await db.insert(reports).values({ interactionId: i.id, reason: 'message' });
    expect(await getMessagesForPrivatePrayer(p)).toEqual([]);
    expect(await deletePrivatePrayer(p)).toBe(true);
    expect(await getPrivatePrayer(p)).toBeNull();
    expect(await db.select().from(prayerInteractions).where(eq(prayerInteractions.prayerId, p))).toEqual([]);
  });

  it('never opens or deletes a prayer that belongs to an account, or one with no link', async () => {
    const author = await user('Ann');
    for (const p of [await prayer(author), await prayer(null)]) {
      expect(await getPrivatePrayer(p)).toBeNull();
      expect(await getMessagesForPrivatePrayer(p)).toEqual([]);
      expect(await deletePrivatePrayer(p)).toBe(false);
      expect(await db.select().from(prayers).where(eq(prayers.id, p))).toHaveLength(1);
    }
  });
});

describe('nobody is left waiting', () => {
  it('offers the least prayed-for prayer first', async () => {
    const zero = await prayer(null, { prayerCount: 0 });
    await prayer(null, { prayerCount: 50 });
    for (let n = 0; n < 4; n++) expect((await getRandomPrayer('any'))?.prayerCount).toBe(0);
    expect((await getRandomPrayer('any', false, null, [zero]))?.id).not.toBe(zero);
  });

  it('lists the newest first', async () => {
    const tag = `qa-${crypto.randomUUID()}`;
    const day = (d: number) => new Date(Date.UTC(2026, 0, d));
    const old = await prayer(null, { content: tag, createdAt: day(1), status: 'active' });
    const recent = await prayer(null, { content: tag, createdAt: day(9), status: 'active' });
    expect((await searchPrayers({ query: tag })).map((r) => r.id)).toEqual([recent, old]);

    const first = await prayer(null, { content: tag, createdAt: day(1), answeredAt: new Date(Date.UTC(2099, 0, 2)), status: 'answered' });
    const second = await prayer(null, { content: tag, createdAt: day(2), answeredAt: new Date(Date.UTC(2099, 0, 1)), status: 'answered' });
    const wall = (await getAnsweredSky(1)).prayers.filter((r) => r.content === tag).map((r) => r.id);
    expect(wall).toEqual([first, second]);
  });

  it('counts only the answered prayers a visitor can open', async () => {
    const before = (await getAnsweredSky(1)).total;
    const shown = await prayer(null, { status: 'answered', answeredAt: new Date() });
    const removed = await prayer(null, { status: 'answered', answeredAt: new Date() });
    await db.insert(reports).values({ prayerId: removed, reason: 'other', status: 'reviewed' });
    const owner = await user('Olive Owner');
    const [group] = await db.insert(groups).values({ name: 'qa', createdBy: owner, inviteCode: crypto.randomUUID() }).returning({ id: groups.id });
    const inGroup = await prayer(owner, { status: 'answered', answeredAt: new Date(), groupId: group.id });
    const sky = await getAnsweredSky(1);
    expect(sky.prayers.map((p) => p.id)).not.toContain(inGroup);
    expect(sky.total).toBe(before + 1);
    expect(sky.prayers.map((p) => p.id)).toContain(shown);
    expect(sky.prayers.map((p) => p.id)).not.toContain(removed);
    await db.delete(reports).where(eq(reports.prayerId, removed));
  });
});
