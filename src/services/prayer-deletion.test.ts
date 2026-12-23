/**
 * Regression guard for pj-s28-12: deleting a prayer failed on foreign keys.
 *
 * The 0000 migration made notifications.related_prayer_id,
 * notifications.related_interaction_id, reports.prayer_id and
 * reports.interaction_id ON DELETE NO ACTION. notifyPrayerAuthor writes
 * related_prayer_id every time someone prays, so most prayers worth deleting
 * had a blocking row, and a bare DELETE on prayers raised a FK violation.
 *
 * deletePrayer now clears those rows first, in one db.batch (a single
 * transaction on neon-http). These tests pin the statement order, the WHERE
 * scoping (author check on every statement), and the action's error path.
 *
 * `@/db` is a real drizzle neon-http instance pointed at a dummy URL, so the
 * statements render exactly as they would be sent. It never connects:
 * `batch` is replaced with a spy, and nothing else is awaited.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/db', async () => {
  const { drizzle } = await import('drizzle-orm/neon-http');
  const { neon } = await import('@neondatabase/serverless');
  const schema = await import('@/db/schema');
  const real = drizzle(neon('postgresql://user:password@localhost/unit_test_never_connects'), { schema });
  return { db: Object.assign(real, { batch: vi.fn() }) };
});
vi.mock('@/services/ai.service', () => ({
  categorizePrayer: vi.fn(),
  moderateContent: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@vercel/blob', () => ({ del: vi.fn() }));

import { deletePrayer } from './prayer.service';
import { deletePrayerAction } from '@/app/actions/lifecycle.actions';
import { auth } from '@/lib/auth';
import { db } from '@/db';
import { del } from '@vercel/blob';

const batchMock = db.batch as unknown as ReturnType<typeof vi.fn>;

type Rendered = { sql: string; params: unknown[] };

/** Render each captured batch item the way the driver would send it. */
function capturedBatch(): Rendered[] {
  expect(batchMock).toHaveBeenCalledTimes(1);
  const items = batchMock.mock.calls[0][0] as { toSQL: () => Rendered }[];
  return items.map((q) => {
    const { sql, params } = q.toSQL();
    return { sql: sql.replace(/\s+/g, ' '), params };
  });
}

const OWNED = /\(select "prayers"\."id" from "prayers" where \(?"prayers"\."id" = \$\d+ and "prayers"\."author_id" = \$\d+\)/;

describe('deletePrayer clears NO ACTION dependents first (pj-s28-12)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends one batch: notifications, report links, then the prayer, in that order', async () => {
    batchMock.mockResolvedValue([[], [], [], [{ id: 'p1' }]]);

    await expect(deletePrayer('p1', 'author-1')).resolves.toBe(true);

    const stmts = capturedBatch();
    expect(stmts).toHaveLength(4);

    // 1. Notifications pointing at the prayer, or at any of its interactions.
    expect(stmts[0].sql).toMatch(/^delete from "notifications" where/);
    expect(stmts[0].sql).toContain('"notifications"."related_prayer_id" in');
    expect(stmts[0].sql).toMatch(
      /"notifications"\."related_interaction_id" in \(select "id" from "prayer_interactions" where "prayer_interactions"\."prayer_id" in/
    );

    // 2. Reports on the prayer's interactions are unlinked, not deleted.
    expect(stmts[1].sql).toMatch(/^update "reports" set "interaction_id" = \$1 where "reports"\."interaction_id" in \(select "id" from "prayer_interactions"/);
    expect(stmts[1].params[0]).toBeNull();

    // 3. Reports on the prayer itself are unlinked.
    expect(stmts[2].sql).toMatch(/^update "reports" set "prayer_id" = \$1 where "reports"\."prayer_id" in/);
    expect(stmts[2].params[0]).toBeNull();

    // 4. The prayer, last.
    expect(stmts[3].sql).toMatch(/^delete from "prayers" where \("prayers"\."id" = \$1 and "prayers"\."author_id" = \$2\) returning/);
    expect(stmts[3].params).toEqual(['p1', 'author-1']);
  });

  it('scopes every cleanup statement to this id AND this author, so a non-owner changes nothing', async () => {
    batchMock.mockResolvedValue([[], [], [], []]);

    await expect(deletePrayer('someone-elses', 'intruder')).resolves.toBe(false);

    const stmts = capturedBatch();
    for (const stmt of stmts.slice(0, 3)) {
      expect(stmt.sql).toMatch(OWNED);
      expect(stmt.params).toContain('someone-elses');
      expect(stmt.params).toContain('intruder');
    }
  });

  it('returns false when the final delete matched no row', async () => {
    batchMock.mockResolvedValue([[], [], [], []]);
    await expect(deletePrayer('missing', 'author-1')).resolves.toBe(false);
  });
});

describe('deletePrayerAction reports a failed delete instead of throwing (pj-s28-12)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(auth).mockResolvedValue({ user: { id: 'author-1' } } as never);
  });

  function form(prayerId: string) {
    const fd = new FormData();
    fd.set('prayerId', prayerId);
    return fd;
  }

  it('returns a user-facing error when the batch throws', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    batchMock.mockRejectedValue(new Error('violates foreign key constraint'));

    const result = await deletePrayerAction(form('p1'));

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toMatch(/could not delete this prayer/i);
      expect(result.error).not.toMatch(/foreign key/i);
    }
    err.mockRestore();
  });

  it('succeeds when the batch deletes the prayer', async () => {
    batchMock.mockResolvedValue([[], [], [], [{ id: 'p1' }]]);
    await expect(deletePrayerAction(form('p1'))).resolves.toEqual({ success: true });
  });
});

/**
 * pj-s28-08 (reviewer R3): the privacy page says a deleted prayer is removed
 * for good, but its photo, audio and video stayed on Vercel Blob. deletePrayer
 * now removes them after the batch succeeds, using the URLs the DELETE
 * returned, so media is only touched when this author's row was deleted.
 */
describe('deletePrayer removes the prayer\'s media from Vercel Blob (pj-s28-08)', () => {
  const IMG = 'https://abc123.public.blob.vercel-storage.com/prayers/1.webp';
  const AUDIO = 'https://abc123.public.blob.vercel-storage.com/audio/1.webm';
  const ELSEWHERE = 'https://example.com/video.mp4';

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(del).mockResolvedValue(undefined);
  });

  it('returns the media URLs from the prayer DELETE', async () => {
    batchMock.mockResolvedValue([[], [], [], []]);
    await deletePrayer('p1', 'author-1');
    const last = capturedBatch()[3].sql;
    expect(last).toMatch(/returning "id", "image_url", "audio_url", "video_url"$/);
  });

  it('deletes only our Blob URLs once the row is deleted', async () => {
    batchMock.mockResolvedValue([[], [], [], [{ id: 'p1', imageUrl: IMG, audioUrl: AUDIO, videoUrl: ELSEWHERE }]]);
    await expect(deletePrayer('p1', 'author-1')).resolves.toBe(true);
    expect(del).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith([IMG, AUDIO]);
  });

  it('does not call Blob when the prayer has no media', async () => {
    batchMock.mockResolvedValue([[], [], [], [{ id: 'p1', imageUrl: null, audioUrl: null, videoUrl: null }]]);
    await expect(deletePrayer('p1', 'author-1')).resolves.toBe(true);
    expect(del).not.toHaveBeenCalled();
  });

  it('does not touch Blob when the caller does not own the prayer', async () => {
    batchMock.mockResolvedValue([[], [], [], []]);
    await expect(deletePrayer('someone-elses', 'intruder')).resolves.toBe(false);
    expect(del).not.toHaveBeenCalled();
  });

  it('does not touch Blob when the batch fails', async () => {
    batchMock.mockRejectedValue(new Error('boom'));
    await expect(deletePrayer('p1', 'author-1')).rejects.toThrow('boom');
    expect(del).not.toHaveBeenCalled();
  });

  it('still succeeds when the Blob delete fails', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(del).mockRejectedValue(new Error('blob down'));
    batchMock.mockResolvedValue([[], [], [], [{ id: 'p1', imageUrl: IMG, audioUrl: null, videoUrl: null }]]);
    await expect(deletePrayer('p1', 'author-1')).resolves.toBe(true);
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});
