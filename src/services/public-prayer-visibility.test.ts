/**
 * Regression guard for public single-prayer reads.
 *
 * pj-s28-14: a group prayer (groupId set) is for group members only, but
 * /p/[id], its metadata, the OG image routes, GET /api/v1/prayers/[id] and
 * /testimony/[id] all read the prayer by id alone, so anyone holding the id
 * could read it.
 *
 * The db is mocked; each WHERE clause is captured and rendered to SQL. (A
 * mocked row would prove nothing: the mock ignores the filter.)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

vi.mock('@/db', () => ({ db: {} }));
vi.mock('@/services/ai.service', () => ({
  categorizePrayer: vi.fn(),
  moderateContent: vi.fn(),
}));

import { getPublicPrayerById, getPrayerById, getTestimonyById } from './prayer.service';
import { db } from '@/db';

const dbMock = db as unknown as Record<string, unknown>;
const dialect = new PgDialect();
let whereClauses: SQL[] = [];

function installDbMock(rows: unknown[]) {
  whereClauses = [];
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'from', 'orderBy', 'limit']) {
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

function rendered(cond: SQL) {
  return dialect.sqlToQuery(cond).sql.replace(/\s+/g, ' ');
}

describe('public single-prayer reads exclude group prayers (pj-s28-14)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('getPublicPrayerById requires group_id is null', async () => {
    installDbMock([]);
    await expect(getPublicPrayerById('p1')).resolves.toBeNull();
    expect(rendered(whereClauses[0])).toContain('"prayers"."group_id" is null');
  });

  it('getTestimonyById requires group_id is null', async () => {
    installDbMock([]);
    await expect(getTestimonyById('p1')).resolves.toBeNull();
    expect(rendered(whereClauses[0])).toContain('"prayers"."group_id" is null');
  });

  it('getPrayerById stays unfiltered for the admin queue and the journal', async () => {
    installDbMock([]);
    await getPrayerById('p1');
    const sqlText = rendered(whereClauses[0]);
    expect(sqlText).not.toContain('group_id');
    expect(sqlText).not.toContain('status');
  });
});
