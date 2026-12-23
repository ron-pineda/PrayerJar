import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ auth: vi.fn(), moderate: vi.fn(), log: vi.fn(), notify: vi.fn(), rate: vi.fn(), add: vi.fn(), answer: vi.fn(), remove: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: h.auth }));
vi.mock('@/services/ai.service', () => ({ moderateContent: h.moderate }));
vi.mock('@/services/moderation-log.service', () => ({ logModerationRejection: h.log }));
vi.mock('@/lib/admin-notify', () => ({ notifyAdmins: h.notify }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: h.rate }));
vi.mock('@/services/your-prayer.service', () => ({ addUpdate: h.add, answerPrayer: h.answer, removeUpdate: h.remove }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { privateLinkPath, newPrivatePrayerId } from '@/lib/private-link';
import { answerPrayerAction, shareUpdateAction } from './your-prayer.actions';

const prayerId = crypto.randomUUID();

describe('words shared on your own prayer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('AUTH_SECRET', 'test-secret');
    h.auth.mockResolvedValue({ user: { id: 'u1' } });
    h.moderate.mockResolvedValue({ safe: true, selfHarm: false });
    h.log.mockResolvedValue(undefined);
    h.notify.mockResolvedValue(undefined);
    h.rate.mockResolvedValue({ allowed: true });
    for (const f of [h.add, h.answer, h.remove]) f.mockResolvedValue(true);
  });

  it('are saved for the signed-in author', async () => {
    expect(await shareUpdateAction({ prayerId }, '  Better today ')).toEqual({ success: true, showHelp: false });
    expect(h.add).toHaveBeenCalledWith(prayerId, { userId: 'u1' }, 'Better today');
  });

  it('are saved for whoever holds the private link, whoever is signed in', async () => {
    const id = newPrivatePrayerId();
    const privateKey = privateLinkPath(id)!.replace('/yours/', '');
    await shareUpdateAction({ prayerId, privateKey }, 'Better today');
    expect(h.add).toHaveBeenCalledWith(id, { privateLink: true }, 'Better today');
  });

  it('go nowhere with a changed link, or signed out without one', async () => {
    expect((await shareUpdateAction({ prayerId, privateKey: `${prayerId}.nope` }, 'Better today')).success).toBe(false);
    h.auth.mockResolvedValue(null);
    expect((await shareUpdateAction({ prayerId }, 'Better today')).success).toBe(false);
    expect(h.add).not.toHaveBeenCalled();
  });

  it.each([['update', () => shareUpdateAction({ prayerId }, 'bad words')], ['answered story', () => answerPrayerAction({ prayerId }, 'bad words', null)]])('are checked before anyone sees them (%s)', async (_name, send) => {
    h.moderate.mockResolvedValue({ safe: false, selfHarm: false });
    expect(await send()).toMatchObject({ success: false, showHelp: false });
    h.moderate.mockResolvedValue({ safe: false, selfHarm: true });
    expect(await send()).toMatchObject({ success: false, showHelp: true });
    expect(h.add).not.toHaveBeenCalled();
    expect(h.answer).not.toHaveBeenCalled();
  });

  it('bring up help when they are fine to share but worrying', async () => {
    h.moderate.mockResolvedValue({ safe: true, selfHarm: true });
    expect(await shareUpdateAction({ prayerId }, 'I am so tired')).toEqual({ success: true, showHelp: true });
    expect(h.notify).toHaveBeenCalled();
  });

  it.each([['refused', () => h.add.mockResolvedValue(false)], ['broken', () => h.add.mockRejectedValue(new Error('db down'))]])('still bring up help when saving is %s', async (_name, breakIt) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    h.moderate.mockResolvedValue({ safe: true, selfHarm: true });
    breakIt();
    expect(await shareUpdateAction({ prayerId }, 'I am so tired')).toMatchObject({ success: false, showHelp: true });
  });

  it.each([['update', () => shareUpdateAction({ prayerId }, 'send help to $needhelp')], ['answered story', () => answerPrayerAction({ prayerId }, 'write me at a@example.com', null)]])('cannot carry contact or payment details (%s)', async (_name, send) => {
    expect(await send()).toMatchObject({ success: false, showHelp: false, error: expect.stringMatching(/phone numbers/i) });
    // A phone number must not hide that someone is in danger.
    h.moderate.mockResolvedValue({ safe: true, selfHarm: true });
    expect(await send()).toMatchObject({ success: false, showHelp: true });
    expect(h.add).not.toHaveBeenCalled();
    expect(h.answer).not.toHaveBeenCalled();
  });

  it('take a photo only from our own uploads, which are checked', async () => {
    expect((await answerPrayerAction({ prayerId }, '', 'https://example.com/unchecked.jpg')).success).toBe(false);
    expect(h.answer).not.toHaveBeenCalled();
    const ours = 'https://abc123.public.blob.vercel-storage.com/prayers/1.webp';
    expect((await answerPrayerAction({ prayerId }, '', ours)).success).toBe(true);
    expect(h.answer).toHaveBeenCalledWith(prayerId, { userId: 'u1' }, null, ours);
  });

  it('are optional when a prayer was answered', async () => {
    expect((await answerPrayerAction({ prayerId }, '', null)).success).toBe(true);
    expect(h.moderate).not.toHaveBeenCalled();
    expect(h.answer).toHaveBeenCalledWith(prayerId, { userId: 'u1' }, null, null);
  });
});
