/** Who is told, who is emailed, and who is left alone, against real Postgres (Neon branch only). */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { db } from '@/db';
import { groups, notifications, prayerInteractions, prayers, users, welcomeDripStatus } from '@/db/schema';

const h = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('resend', () => ({ Resend: class { emails = { send: h.send }; } }));
vi.mock('@vercel/blob', () => ({ del: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('@/services/ai.service', () => ({ moderateContent: vi.fn(), categorizePrayer: vi.fn() }));

import { GET as followups } from '@/app/api/cron/prayer-followups/route';
import { GET as morning } from '@/app/api/cron/morning-email/route';
import { GET as welcome } from '@/app/api/cron/welcome-drip/route';
import { GET as openedStop, POST as oneClickStop } from '@/app/api/unsubscribe/[key]/route';
import { stopEmailsPath } from '@/lib/unsubscribe';
import { sendWelcome1Email } from './email.service';
import { prayForRequest } from './interaction.service';
import { deleteUserAccount } from './account.service';
import { getNotificationsForUser, getUnreadCount, notifyMessageReceived, notifyPrayerAnswered, notifyPrayerAuthor } from './notification.service';

const people: string[] = [];
const loose: string[] = [];
const mail = (id: string) => `qa-${id}@example.invalid`;
const sentTo = () => h.send.mock.calls.map(([m]) => m.to);

async function user(extra: Partial<typeof users.$inferInsert> = {}) {
  const id = crypto.randomUUID();
  await db.insert(users).values({ id, name: 'Fred Friend', email: mail(id), emailPreference: 'realtime', ...extra });
  people.push(id);
  return id;
}
async function prayer(authorId: string | null, extra: Partial<typeof prayers.$inferInsert> = {}) {
  const [row] = await db.insert(prayers).values({ authorId, content: 'SECRET WORDS', category: 'other', expiresAt: new Date(), ...extra }).returning({ id: prayers.id });
  if (!authorId) loose.push(row.id);
  return row.id;
}
const pray = async (prayerId: string, userId: string | null, message: string | null = null) =>
  (await db.insert(prayerInteractions).values({ prayerId, userId, message, isAnonymous: false }).returning({ id: prayerInteractions.id }))[0].id;

beforeEach(() => { h.send.mockReset().mockResolvedValue({ data: { id: 'x' }, error: null }); process.env.CRON_SECRET = 'qa'; process.env.AUTH_SECRET ??= 'qa-secret'; });
afterEach(async () => {
  const ids = loose.splice(0);
  if (ids.length) {
    await db.delete(notifications).where(inArray(notifications.relatedPrayerId, ids));
    await db.delete(prayers).where(inArray(prayers.id, ids));
  }
  for (const id of people.splice(0)) await deleteUserAccount(id);
});

describe('when a prayer is answered', () => {
  it('tells everyone who prayed, once each, and nobody else', async () => {
    const [author, twice, off, stranger] = [await user(), await user(), await user({ emailPreference: 'off' }), await user()];
    const p = await prayer(author, { status: 'answered', answeredAt: new Date(), displayName: 'Maria' });
    for (const u of [twice, twice, off, author, null]) await pray(p, u);
    await notifyPrayerAnswered(p);

    expect(await getNotificationsForUser(twice)).toMatchObject([{ type: 'prayer_answered', relatedPrayerId: p }]);
    expect(await getUnreadCount(off)).toBe(1);
    expect(await getUnreadCount(author)).toBe(0);
    expect(await getUnreadCount(stranger)).toBe(0);
    expect(sentTo()).toEqual([mail(twice)]);
    expect(h.send.mock.calls[0][0].subject).toContain('Maria');
    expect(JSON.stringify(h.send.mock.calls)).not.toContain('SECRET WORDS');
  });

  it('works when it was shared without an account, and never names someone who asked not to be', async () => {
    const friend = await user();
    const p = await prayer(null, { status: 'answered', answeredAt: new Date(), displayName: 'Maria', isAnonymous: true });
    await pray(p, friend);
    await notifyPrayerAnswered(p);
    expect(sentTo()).toEqual([mail(friend)]);
    expect(JSON.stringify(h.send.mock.calls)).not.toContain('Maria');
  });

  it('says nothing about a prayer only a group could see', async () => {
    const [author, friend] = [await user(), await user()];
    const [g] = await db.insert(groups).values({ name: 'qa', createdBy: author, inviteCode: crypto.randomUUID() }).returning({ id: groups.id });
    const p = await prayer(author, { status: 'answered', answeredAt: new Date(), groupId: g.id });
    await pray(p, friend);
    await notifyPrayerAnswered(p);
    expect(await getUnreadCount(friend)).toBe(0);
    expect(h.send).not.toHaveBeenCalled();
  });
});

describe('when someone prays', () => {
  it('emails the first prayer and every written one, not each tap', async () => {
    const [author, friend] = [await user(), await user()];
    const p = await prayer(author);
    const tap = () => prayForRequest({ prayerId: p, userId: null, isAnonymous: true });
    // At the same moment: exactly one of them was first, and that one is told.
    await Promise.all([tap(), tap()]);
    await vi.waitFor(async () => expect(await getUnreadCount(author)).toBe(2), 5000);
    await vi.waitFor(() => expect(h.send).toHaveBeenCalledTimes(1), 5000);
    await notifyMessageReceived(await pray(p, friend, 'Lord, be near.'));
    expect(h.send).toHaveBeenCalledTimes(2);
    expect(h.send.mock.calls[1][0].text).toContain('Lord, be near.');
    expect(await getUnreadCount(author)).toBe(3);
  });

  it('the first to pray sends it even if someone else prayed a moment later, and a refused email is an error', async () => {
    const author = await user();
    h.send.mockResolvedValue({ data: null, error: { message: 'quota' } });
    await expect(notifyPrayerAuthor(await prayer(author, { prayerCount: 2 }), true)).rejects.toThrow('quota');
  });

  it('an old badge neither shows nor counts', async () => {
    const u = await user();
    await db.insert(notifications).values({ userId: u, type: 'badge_earned' });
    expect(await getNotificationsForUser(u)).toEqual([]);
    expect(await getUnreadCount(u)).toBe(0);
  });
});

describe('the check-in a few days later', () => {
  const run = () => followups(new NextRequest('http://localhost/x', { headers: { authorization: 'Bearer qa' } }));
  const ago = (hours: number) => new Date(Date.now() - hours * 36e5);

  it('reaches everyone between three and seven days, once, and one email a person', async () => {
    const [three, five, tooSoon, tooLate, off] = [await user(), await user(), await user(), await user(), await user({ emailPreference: 'off' })];
    await prayer(three, { createdAt: ago(73) });
    await prayer(five, { createdAt: ago(100) });
    await prayer(five, { createdAt: ago(120) });
    await prayer(tooSoon, { createdAt: ago(20) });
    await prayer(tooLate, { createdAt: ago(200) });
    await prayer(off, { createdAt: ago(80) });
    await run();
    const ours = () => sentTo().filter((to) => people.some((id) => mail(id) === to)).sort();
    expect(ours()).toEqual([mail(three), mail(five)].sort());
    await run();
    expect(ours()).toHaveLength(2);
  });

  it('asks once even if the job runs twice at the same moment', async () => {
    const u = await user();
    await prayer(u, { createdAt: ago(80) });
    await Promise.all([run(), run()]);
    expect(sentTo().filter((to) => to === mail(u))).toHaveLength(1);
  });

  it('tries again tomorrow when the email could not be sent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const u = await user();
    const p = await prayer(u, { createdAt: ago(80) });
    h.send.mockResolvedValue({ data: null, error: { message: 'down' } });
    await run();
    expect((await db.select({ at: prayers.followUpSentAt }).from(prayers).where(eq(prayers.id, p)))[0].at).toBeNull();
  });
});

it('one click stops every email', async () => {
  const u = await user({ notifyOnDigest: true });
  const key = stopEmailsPath(u)!.split('/').pop()!;
  const res = await oneClickStop(new NextRequest('http://localhost/x', { method: 'POST' }), { params: Promise.resolve({ key }) });
  expect(res.status).toBe(200);
  const [row] = await db.select({ pref: users.emailPreference, morning: users.notifyOnDigest }).from(users).where(eq(users.id, u));
  expect(row).toEqual({ pref: 'off', morning: false });
  expect((await oneClickStop(new NextRequest('http://localhost/x', { method: 'POST' }), { params: Promise.resolve({ key: 'x.y' }) })).status).toBe(404);
});

it('a mail app that opens the address instead lands on the page that asks', async () => {
  const res = await openedStop(new NextRequest('http://localhost/api/unsubscribe/k.s'), { params: Promise.resolve({ key: 'k.s' }) });
  expect(new URL(res.headers.get('location')!).pathname).toBe('/unsubscribe/k.s');
});

it('a refused first welcome does not lose the second', async () => {
  const u = await user();
  h.send.mockResolvedValueOnce({ data: null, error: { message: 'down' } });
  await expect(sendWelcome1Email(u, mail(u))).rejects.toThrow('down');
  const [row] = await db.select().from(welcomeDripStatus).where(eq(welcomeDripStatus.userId, u));
  expect(row).toMatchObject({ email1SentAt: null, email2SentAt: null });
});

describe('the emails that go out on a schedule', () => {
  const cron = () => new NextRequest('http://localhost/x', { headers: { authorization: 'Bearer qa' } });
  const ours = () => sentTo().filter((to) => people.some((id) => mail(id) === to));

  it('the morning email goes only to people who chose it, and counts what is real', async () => {
    const chose = await user({ notifyOnDigest: true, name: 'Maria Lopez' });
    await user({ notifyOnDigest: false });
    await user({ notifyOnDigest: true, emailPreference: 'off' });
    await pray(await prayer(chose), null);
    await morning(cron());
    expect(ours()).toEqual([mail(chose)]);
    const sent = h.send.mock.calls.map(([m]) => m).find((m) => m.to === mail(chose));
    expect(sent.subject).toBe('Good morning, Maria');
    expect(sent.text).toContain('1 person prayed for you yesterday');
    expect(sent.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });

  it('waits for the end of quiet hours', async () => {
    const u = await user({ notifyOnDigest: true, quietHoursStart: 0, quietHoursEnd: 24, quietHoursTimezone: 'UTC' });
    await morning(cron());
    const sent = h.send.mock.calls.map(([m]) => m).find((m) => m.to === mail(u));
    expect(new Date(sent.scheduledAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('the second welcome is sent once, and not to someone who stopped emails', async () => {
    const [on, off] = [await user(), await user({ emailPreference: 'off' })];
    await db.insert(welcomeDripStatus).values([on, off].map((userId) => ({ userId, createdAt: new Date(Date.now() - 30 * 36e5) })));
    await welcome(cron());
    await welcome(cron());
    expect(ours()).toEqual([mail(on)]);
  });
});

it('a new account hears about prayer, and is not signed up for the morning email', async () => {
  const id = crypto.randomUUID();
  await db.insert(users).values({ id, email: mail(id) });
  people.push(id);
  const [row] = await db.select({ pref: users.emailPreference, morning: users.notifyOnDigest }).from(users).where(eq(users.id, id));
  expect(row).toEqual({ pref: 'realtime', morning: false });
});
