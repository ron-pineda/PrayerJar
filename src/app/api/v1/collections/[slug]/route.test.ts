/**
 * pj-s28-17 (reviewer R1): GET /api/v1/collections/[slug] listed every prayer
 * in a published collection by id alone, so a group prayer, an expired one or
 * one removed by moderation stayed readable there. Both queries (the total and
 * the page) must apply the public wall rules.
 *
 * The db is mocked; each WHERE clause is captured and rendered to SQL.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { NextRequest } from 'next/server';

vi.mock('@/db', () => ({ db: {} }));

import { db } from '@/db';
import { GET } from './route';

const dbMock = db as unknown as Record<string, unknown>;
const dialect = new PgDialect();
let whereClauses: SQL[] = [];

function installDbMock(results: unknown[][]) {
  whereClauses = [];
  let call = 0;
  dbMock.select = vi.fn(() => {
    const rows = results[call++] ?? [];
    const chain: Record<string, unknown> = {};
    for (const m of ['from', 'innerJoin', 'orderBy', 'limit', 'offset']) {
      chain[m] = vi.fn(() => chain);
    }
    chain.where = vi.fn((cond: SQL) => {
      whereClauses.push(cond);
      return chain;
    });
    chain.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
      Promise.resolve(rows).then(resolve, reject);
    return chain;
  });
}

const rendered = (cond: SQL) => dialect.sqlToQuery(cond).sql.replace(/\s+/g, ' ');

describe('GET /api/v1/collections/[slug] applies public visibility (pj-s28-17)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('filters the count and the page to public wall prayers', async () => {
    installDbMock([[{ id: 'c1', slug: 'hope', isPublished: true }], [{ total: 0 }], []]);
    const res = await GET(new NextRequest('http://localhost/api/v1/collections/hope'), {
      params: Promise.resolve({ slug: 'hope' }),
    });
    expect(res.status).toBe(200);
    // [0] collection lookup, [1] total, [2] page
    expect(whereClauses).toHaveLength(3);
    for (const cond of whereClauses.slice(1)) {
      const sqlText = rendered(cond);
      expect(sqlText).toContain('"collectionPrayers"."collectionId" = $');
      expect(sqlText).toContain('"prayers"."status" in ($');
      expect(sqlText).toContain('"prayers"."group_id" is null');
      expect(sqlText).toContain('not exists (select 1 from "reports"');
      expect(sqlText).toContain(`"reports"."status" = 'reviewed'`);
    }
  });
});
