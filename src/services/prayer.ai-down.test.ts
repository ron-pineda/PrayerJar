import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ values: vi.fn(), generateText: vi.fn() }));

vi.mock('ai', () => ({ gateway: () => 'model', generateText: h.generateText, Output: { object: (o: unknown) => o } }));
vi.mock('@/db', () => ({
  db: { insert: () => ({ values: (v: object) => { h.values(v); return { returning: async () => [{ id: 'p1', ...v }] }; } }) },
}));
vi.mock('@/services/moderation-log.service', () => ({ logModerationRejection: vi.fn() }));

import { createPrayer } from './prayer.service';

const input = { content: 'Please pray for my mom', isAnonymous: false, isUrgent: false, authorId: null };

describe('createPrayer when the AI gateway is unavailable (pj-s28-21)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.useRealTimers());

  it('still saves the prayer, uncategorized, when AI calls fail', async () => {
    h.generateText.mockRejectedValue(new Error('gateway down'));
    await expect(createPrayer(input)).resolves.toMatchObject({ id: 'p1' });
    expect(h.values).toHaveBeenCalledWith(
      expect.objectContaining({ content: input.content, category: 'other', tags: [], suggestedVerse: null })
    );
  });

  it('still saves the prayer when AI calls hang', async () => {
    vi.useFakeTimers();
    h.generateText.mockReturnValue(new Promise(() => {}));
    const result = createPrayer(input);
    await vi.advanceTimersByTimeAsync(8000);
    await expect(result).resolves.toMatchObject({ id: 'p1' });
  });
});
