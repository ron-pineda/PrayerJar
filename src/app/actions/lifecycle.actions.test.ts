import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ update: vi.fn(), answered: vi.fn(), moderate: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn().mockResolvedValue({ user: { id: 'u1', name: 'Real Name' } }) }));
vi.mock('@/services/prayer.service', () => ({ updatePrayer: h.update, markPrayerAnswered: h.answered, deletePrayer: vi.fn() }));
vi.mock('@/services/ai.service', () => ({ moderateContent: h.moderate }));
vi.mock('@/lib/admin-notify', () => ({ notifyAdmins: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/services/moderation-log.service', () => ({ logModerationRejection: vi.fn().mockResolvedValue(undefined) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { markAnsweredAction, updatePrayerAction } from './lifecycle.actions';

function edit(displayName: string) {
  const form = new FormData();
  form.set('prayerId', crypto.randomUUID());
  form.set('content', 'Please pray for my mom');
  form.set('isUrgent', 'false');
  form.set('displayName', displayName);
  return updatePrayerAction(form);
}

describe('changing the name on a prayer', () => {
  beforeEach(() => {
    h.update.mockReset().mockResolvedValue({ id: 'p1' });
    h.moderate.mockReset().mockResolvedValue({ safe: true, selfHarm: false });
  });

  it('removes the name entirely when it is emptied', async () => {
    await edit('');
    expect(h.update.mock.calls[0][2]).toMatchObject({ displayName: null, isAnonymous: true });
  });

  it('checks a new name before anyone sees it', async () => {
    await edit('Maria');
    expect(h.moderate.mock.calls[0][0]).toContain('Maria');
    expect(h.update.mock.calls[0][2]).toMatchObject({ displayName: 'Maria', isAnonymous: false });
  });

  it('refuses contact details', async () => {
    expect((await edit('me@example.com')).success).toBe(false);
    expect(h.update).not.toHaveBeenCalled();
  });
});

it('an answered story is checked before it goes on the public wall', async () => {
  h.moderate.mockResolvedValue({ safe: false, selfHarm: false });
  const form = new FormData();
  form.set('prayerId', crypto.randomUUID());
  form.set('testimony', 'bad words');
  expect((await markAnsweredAction(form)).success).toBe(false);
  expect(h.answered).not.toHaveBeenCalled();
});

describe('someone in danger is always offered help', () => {
  const answer = (testimony: string) => {
    const form = new FormData();
    form.set('prayerId', crypto.randomUUID());
    form.set('testimony', testimony);
    return markAnsweredAction(form);
  };
  beforeEach(() => {
    h.answered.mockReset().mockResolvedValue(true);
    h.moderate.mockReset().mockResolvedValue({ safe: true, selfHarm: true });
  });

  it('after an answered story is saved, refused, or fails to save', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await answer('so tired')).toEqual({ success: true, showHelp: true });
    expect(await answer('so tired, call 555-123-4567')).toMatchObject({ success: false, showHelp: true });
    h.answered.mockResolvedValue(false);
    expect(await answer('so tired')).toMatchObject({ success: false, showHelp: true });
    h.answered.mockRejectedValue(new Error('db down'));
    expect(await answer('so tired')).toMatchObject({ success: false, showHelp: true });
  });

  it('after an edit is refused', async () => {
    expect(await edit('Maria')).toMatchObject({ success: false, showHelp: true });
  });
});

it.each(['imageUrl', 'videoUrl'])('refuses a %s that did not come through our own upload', async (field) => {
  h.moderate.mockResolvedValue({ safe: true, selfHarm: false });
  h.answered.mockReset().mockResolvedValue(true);
  const send = (url: string) => {
    const form = new FormData();
    form.set('prayerId', crypto.randomUUID());
    form.set(field, url);
    return markAnsweredAction(form);
  };
  expect((await send('https://evil.example/tracker.mp4')).success).toBe(false);
  expect(h.answered).not.toHaveBeenCalled();
  expect((await send('https://abc.public.blob.vercel-storage.com/x')).success).toBe(true);
});
