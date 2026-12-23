import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

const h = vi.hoisted(() => ({ values: vi.fn(), categorize: vi.fn(), moderate: vi.fn(), where: vi.fn(), rows: [] as unknown[] }));

vi.mock('@/db', () => {
  const chain: Record<string, unknown> = {};
  for (const m of ['from', 'innerJoin']) chain[m] = () => chain;
  chain.where = (c: unknown) => { h.where(c); return chain; };
  chain.limit = async () => h.rows;
  return {
    db: {
      select: () => chain,
      insert: () => ({ values: (v: object) => { h.values(v); return { returning: async () => [{ id: 'p1', ...v }] }; } }),
    },
  };
});
vi.mock('@/services/ai.service', () => ({ categorizePrayer: h.categorize, moderateContent: h.moderate }));
vi.mock('@/services/moderation-log.service', () => ({ logModerationRejection: vi.fn() }));
vi.mock('@/lib/auth', () => ({ auth: async () => null }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: async () => ({ allowed: true }) }));
vi.mock('@/lib/progressive-disclosure', () => ({ refreshActivityLevel: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));

import { submitPrayerAction } from '@/app/actions/prayer.actions';
import { hasPrayedForOthers } from './prayer.service';

function form(category?: string) {
  const fd = new FormData();
  fd.set('content', 'Please pray for my mom');
  fd.set('isAnonymous', 'false');
  fd.set('isUrgent', 'false');
  if (category !== undefined) fd.set('category', category);
  return fd;
}

describe('the category a person picks is saved (pj-s28-23)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.moderate.mockResolvedValue({ safe: true, selfHarm: false });
    h.categorize.mockResolvedValue({ category: 'health', tags: ['mom'], verse: 'Psalm 23:1' });
  });

  it("uses the person's choice, and still keeps the AI's tags and verse", async () => {
    expect(await submitPrayerAction(form('family'))).toMatchObject({ success: true });
    expect(h.values).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'family', tags: ['mom'], suggestedVerse: 'Psalm 23:1' })
    );
  });

  it('keeps an explicit "other"', async () => {
    await submitPrayerAction(form('other'));
    expect(h.values).toHaveBeenCalledWith(expect.objectContaining({ category: 'other' }));
  });

  it('keeps the choice when the AI is down', async () => {
    h.categorize.mockResolvedValue({ category: 'other', tags: [], verse: null });
    await submitPrayerAction(form('grief'));
    expect(h.values).toHaveBeenCalledWith(expect.objectContaining({ category: 'grief' }));
  });

  // 'healing' is what a page opened before this release still sends.
  it.each([['general'], ['healing'], ['nonsense'], [undefined]])('lets the AI choose for %s and still posts', async (value) => {
    expect(await submitPrayerAction(form(value))).toMatchObject({ success: true });
    expect(h.values).toHaveBeenCalledWith(expect.objectContaining({ category: 'health' }));
  });
});

describe('hasPrayedForOthers (pj-s28-24)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('is true only when a matching prayer exists', async () => {
    h.rows = [{ id: 'p1' }];
    expect(await hasPrayedForOthers('any', false, 'u1')).toBe(true);
    h.rows = [];
    expect(await hasPrayedForOthers('any', false, 'u1')).toBe(false);
  });

  it('applies the same wall, category and urgent filters as getRandomPrayer', async () => {
    h.rows = [];
    await hasPrayedForOthers('grief', true, 'u1');
    const { sql, params } = new PgDialect().sqlToQuery(h.where.mock.calls[0][0] as SQL);
    for (const part of ['"status"', '"group_id" is null', 'not exists', '"category"', '"user_id"', '"author_id" is null']) {
      expect(sql).toContain(part);
    }
    expect(params).toEqual(expect.arrayContaining(['active', 'grief', true, 'u1']));
  });
});
