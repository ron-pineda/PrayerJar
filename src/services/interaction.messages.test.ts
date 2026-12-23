import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ moderate: vi.fn(), log: vi.fn(), received: vi.fn(), rows: [{ id: 'i1' }] as { id: string }[], writes: 0 }));
vi.mock('@/db', async () => {
  const { sql } = await import('drizzle-orm');
  const write = () => {
    h.writes++;
    const done = { where: () => done, returning: async () => h.rows };
    return { set: () => done, values: () => done };
  };
  const select = () => ({ from: () => ({ where: () => ({ getSQL: () => sql`select 1` }) }) });
  return { db: { insert: write, update: write, select } };
});
vi.mock('./ai.service', () => ({ moderateContent: h.moderate }));
vi.mock('./moderation-log.service', () => ({ logModerationRejection: h.log }));
vi.mock('./notification.service', () => ({ notifyPrayerAuthor: vi.fn().mockResolvedValue(undefined), notifyMessageReceived: h.received }));
vi.mock('./badge.service', () => ({ evaluateBadgesForUser: vi.fn().mockResolvedValue([]), updateStreak: vi.fn().mockResolvedValue(undefined) }));

import { addMessage, prayForRequest } from './interaction.service';

const send = (message: string) => addMessage({ interactionId: 'i1', userId: null, message, isAnonymous: false });

describe('a message left after praying', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.rows = [{ id: 'i1' }];
    h.writes = 0;
    h.moderate.mockResolvedValue({ safe: true, selfHarm: false });
    h.log.mockResolvedValue(undefined);
    h.received.mockResolvedValue(undefined);
  });

  it('is saved and the author is told', async () => {
    await expect(send('Lord, be near them.')).resolves.toEqual({ selfHarm: false });
    expect(h.received).toHaveBeenCalledWith('i1');
  });

  it('is refused when it carries contact details, without asking the AI', async () => {
    await expect(send('text me 555-123-4567')).rejects.toThrow('contact-details');
    expect(h.moderate).not.toHaveBeenCalled();
    expect(h.writes).toBe(0);
  });

  it('is not delivered when the AI could not check it', async () => {
    h.moderate.mockResolvedValue({ safe: true, selfHarm: false, unavailable: true });
    await expect(send('Lord, be near them.')).rejects.toThrow('unavailable');
    expect(h.writes).toBe(0);
  });

  it('is refused when unsafe', async () => {
    h.moderate.mockResolvedValue({ safe: false, selfHarm: false });
    await expect(send('something cruel')).rejects.toThrow('moderation');
    expect(h.writes).toBe(0);
  });

  it('says when the writer may be in crisis, even though it was refused', async () => {
    h.moderate.mockResolvedValue({ safe: false, selfHarm: true });
    await expect(send('words')).rejects.toMatchObject({ message: 'moderation', selfHarm: true });
  });

  it('says so when there is no matching prayer to attach to', async () => {
    h.rows = [];
    await expect(send('Lord, be near them.')).rejects.toThrow('not-found');
    expect(h.received).not.toHaveBeenCalled();
  });

  it('gets the same checks through the API path', async () => {
    await expect(
      prayForRequest({ prayerId: 'p1', userId: null, message: 'cashapp me', isAnonymous: true }),
    ).rejects.toThrow('contact-details');
    expect(h.writes).toBe(0);
  });
});
