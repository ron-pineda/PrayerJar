import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ update: vi.fn(), moderate: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: vi.fn().mockResolvedValue({ user: { id: 'u1', name: 'Real Name' } }) }));
vi.mock('@/services/prayer.service', () => ({ updatePrayer: h.update, markPrayerAnswered: vi.fn(), renewPrayer: vi.fn(), deletePrayer: vi.fn() }));
vi.mock('@/services/ai.service', () => ({ moderateContent: h.moderate }));
vi.mock('@/services/moderation-log.service', () => ({ logModerationRejection: vi.fn().mockResolvedValue(undefined) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { updatePrayerAction } from './lifecycle.actions';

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
