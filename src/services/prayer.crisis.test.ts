import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ moderate: vi.fn(), notify: vi.fn() }));
vi.mock('@/db', () => ({ db: { insert: () => ({ values: () => ({ returning: async () => [{ id: 'p1' }] }) }) } }));
vi.mock('./ai.service', () => ({ moderateContent: h.moderate, categorizePrayer: vi.fn().mockResolvedValue({ category: 'other', tags: [], verse: null }) }));
vi.mock('./moderation-log.service', () => ({ logModerationRejection: vi.fn() }));
vi.mock('@/lib/admin-notify', () => ({ notifyAdmins: h.notify }));

import { createPrayer } from './prayer.service';

const input = { content: 'I am so tired of living', isAnonymous: true, isUrgent: false, authorId: null };

describe('a prayer that is posted but sounds like a crisis', () => {
  beforeEach(() => { vi.clearAllMocks(); h.notify.mockResolvedValue(undefined); });

  it('is posted, asks for help to be shown, and alerts admins without quoting it', async () => {
    h.moderate.mockResolvedValue({ safe: true, selfHarm: true });
    expect(await createPrayer(input)).toMatchObject({ id: 'p1', selfHarm: true });
    expect(h.notify).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(h.notify.mock.calls[0])).not.toContain('tired of living');
  });

  it('an ordinary prayer does neither', async () => {
    h.moderate.mockResolvedValue({ safe: true, selfHarm: false });
    expect(await createPrayer(input)).toMatchObject({ selfHarm: false });
    expect(h.notify).not.toHaveBeenCalled();
  });
});
