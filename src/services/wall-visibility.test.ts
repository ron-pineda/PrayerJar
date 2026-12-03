/**
 * Regression guard for pj-s28-07.
 *
 * Prayer auto-expiry was suspended by owner decision (pj-s26-13): a prayer
 * stays on the wall until its author marks it answered or removes it. The
 * cron was disabled, but every wall read still filtered on
 * `expires_at > now`, so each new prayer silently vanished from /browse,
 * /pray and the homepage at day 30 while its status stayed 'active'.
 *
 * `status` is now the single source of truth for visibility. These tests
 * capture the WHERE clause each wall query sends and render it to SQL, so
 * they fail if an `expires_at` filter is ever reintroduced. (A mocked row
 * with a past expiresAt would prove nothing: the mock returns it regardless
 * of the filter.)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

vi.mock('@/db', () => ({ db: {} }));
vi.mock('@/services/ai.service', () => ({
  categorizePrayer: vi.fn(),
  moderateContent: vi.fn(),
}));

import { getRandomPrayer, searchPrayers } from './prayer.service';
import {
  getActivePrayerCount,
  getCommunityPrayerSnippet,
  getHomepageData,
} from './homepage.service';
import { getPastoralStats } from './pastoral.service';
import { db } from '@/db';

const dbMock = db as unknown as Record<string, unknown>;
const dialect = new PgDialect();

/** A prayer whose 30-day stamp is long past but which nobody has answered or removed. */
const pastDueActivePrayer = {
  id: 'p-past-due',
  content: 'Still praying for my dad',
  status: 'active',
  expiresAt: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000),
};

let whereClauses: SQL[] = [];

/**
 * A chainable query-builder stand-in. Every method returns the chain, the
 * chain is awaitable, and each `.where()` argument is recorded so the test
 * can render it.
 */
function installDbMock(rows: unknown[]) {
  whereClauses = [];
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'from', 'innerJoin', 'orderBy', 'limit', 'offset']) {
    chain[method] = vi.fn(() => chain);
  }
  chain.where = vi.fn((cond: SQL) => {
    whereClauses.push(cond);
    return chain;
  });
  chain.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
    Promise.resolve(rows).then(resolve, reject);
  dbMock.select = vi.fn(() => chain);
}

function renderedSql(cond: SQL): string {
  return dialect.sqlToQuery(cond).sql;
}

function expectStatusOnlyVisibility(cond: SQL | undefined) {
  expect(cond).toBeDefined();
  const sqlText = renderedSql(cond!);
  expect(sqlText).toContain('"status"');
  expect(sqlText).not.toContain('expires_at');
}

describe('wall visibility ignores expiresAt (pj-s28-07)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('getRandomPrayer still returns an active prayer whose expiresAt is past', async () => {
    installDbMock([pastDueActivePrayer]);

    const result = await getRandomPrayer('any');

    expect(result).toEqual(pastDueActivePrayer);
    expectStatusOnlyVisibility(whereClauses[0]);
  });

  it('getRandomPrayer with a viewer and filters still has no expiry filter', async () => {
    installDbMock([pastDueActivePrayer]);

    await getRandomPrayer('health', true, 'viewer-1');

    // whereClauses[0] is the already-prayed subquery; the wall query is last.
    expectStatusOnlyVisibility(whereClauses[whereClauses.length - 1]);
  });

  it('searchPrayers still returns an active prayer whose expiresAt is past', async () => {
    installDbMock([pastDueActivePrayer]);

    const result = await searchPrayers({ query: 'dad', category: 'any', excludeUserId: 'viewer-1' });

    expect(result).toEqual([pastDueActivePrayer]);
    expectStatusOnlyVisibility(whereClauses[0]);
  });

  it('getCommunityPrayerSnippet (homepage) still returns a past-due active prayer', async () => {
    installDbMock([{ id: pastDueActivePrayer.id, content: pastDueActivePrayer.content }]);

    const result = await getCommunityPrayerSnippet('viewer-1');

    expect(result).toEqual({ id: pastDueActivePrayer.id, content: pastDueActivePrayer.content });
    expectStatusOnlyVisibility(whereClauses[0]);
  });

  it('getActivePrayerCount (homepage) counts past-due active prayers', async () => {
    installDbMock([{ count: 1 }]);

    const result = await getActivePrayerCount('author-1');

    expect(result).toBe(1);
    expectStatusOnlyVisibility(whereClauses[0]);
  });

  it('getHomepageData no longer reports an "expiring soon" countdown', async () => {
    installDbMock([{ count: 0 }]);

    const data = await getHomepageData('user-1');

    expect(data).not.toHaveProperty('expiringCount');
    for (const cond of whereClauses) {
      expect(renderedSql(cond)).not.toContain('expires_at');
    }
  });

  it('getPastoralStats counts past-due active church prayers', async () => {
    installDbMock([{ value: 2 }]);

    const stats = await getPastoralStats('church-1');

    expect(stats.activePrayers).toBe(2);
    expectStatusOnlyVisibility(whereClauses[0]);
  });
});

/**
 * pj-s28-17: the wall reads behind /pray, /browse, the random/search APIs and
 * the homepage card filtered on status only. A prayer an admin removed via
 * "Remove Content" could be put back to active by its author before pj-s28-10,
 * so status alone does not prove it was not removed. Each wall read must carry
 * the same NOT EXISTS guard as the single-prayer reads (pj-s28-15).
 */
const MODERATION_GUARD =
  /not exists \(select 1 from "reports" where "reports"\."prayer_id" = "prayers"\."id" and "reports"\."status" = 'reviewed'\)/;

describe('wall reads hide content removed by moderation (pj-s28-17)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('getRandomPrayer (/pray, random API) excludes removed content', async () => {
    installDbMock([]);
    await getRandomPrayer('any');
    expect(renderedSql(whereClauses[0])).toMatch(MODERATION_GUARD);
  });

  it('getRandomPrayer with a viewer applies the guard to the wall query, not just the subquery', async () => {
    installDbMock([]);
    await getRandomPrayer('health', true, 'viewer-1');
    expect(renderedSql(whereClauses[whereClauses.length - 1])).toMatch(MODERATION_GUARD);
  });

  it('searchPrayers (/browse, search API) excludes removed content', async () => {
    installDbMock([]);
    await searchPrayers({ query: 'dad', category: 'any', excludeUserId: 'viewer-1' });
    expect(renderedSql(whereClauses[0])).toMatch(MODERATION_GUARD);
  });

  it('getCommunityPrayerSnippet (homepage card) excludes removed content', async () => {
    installDbMock([]);
    await getCommunityPrayerSnippet('viewer-1');
    expect(renderedSql(whereClauses[0])).toMatch(MODERATION_GUARD);
  });
});
