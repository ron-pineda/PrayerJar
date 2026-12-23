import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn().mockResolvedValue({ user: { id: 'u1', name: 'Real Name' } }) }));
vi.mock('@/services/prayer.service', () => ({ createPrayer: h.create, ModerationError: class extends Error {} }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn().mockResolvedValue({ allowed: true }) }));
vi.mock('@/lib/progressive-disclosure', () => ({ refreshActivityLevel: vi.fn().mockResolvedValue(undefined) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({ headers: vi.fn().mockResolvedValue(new Headers()) }));

import { submitPrayerAction } from './prayer.actions';

function share(displayName?: string) {
  const form = new FormData();
  form.set('content', 'Please pray for my mom');
  if (displayName !== undefined) form.set('displayName', displayName);
  return submitPrayerAction(form);
}

describe('the name on a shared prayer', () => {
  beforeEach(() => h.create.mockReset().mockResolvedValue({ id: 'p1', selfHarm: false }));

  it('keeps the name they typed', async () => {
    await share(' Maria ');
    expect(h.create).toHaveBeenCalledWith(expect.objectContaining({ displayName: 'Maria', isAnonymous: false }));
  });

  it.each([undefined, '', '  '])('is anonymous when they leave it empty (%j), even when signed in', async (given) => {
    await share(given);
    expect(h.create).toHaveBeenCalledWith(expect.objectContaining({ displayName: null, isAnonymous: true }));
  });

  it('says so, and posts nothing, when the name carries contact details', async () => {
    expect(await share('me@example.com')).toMatchObject({ success: false, error: expect.stringMatching(/first name/i) });
    expect(h.create).not.toHaveBeenCalled();
  });
});
