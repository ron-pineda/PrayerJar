import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

// --- DB mock state (captured by reference in the factory, so hoisting is fine) ---
let mockDbResults: unknown[][] = [];
let callIndex = 0;
// WHERE condition of each select, keyed by the select's call index.
const whereBySelect: Record<number, unknown> = {};

// --- Mocks ---

vi.mock('@/db', () => {
  const makeChain = (result: unknown, idx: number) => ({
    from: vi.fn().mockReturnThis(),
    where: vi.fn(function (this: unknown, cond: unknown) {
      whereBySelect[idx] = cond;
      return this;
    }),
    innerJoin: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    groupBy: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockImplementation(() => Promise.resolve(result)),
    then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  });

  const dbProxy = new Proxy({} as Record<string, unknown>, {
    get(_target, prop) {
      if (prop === 'select' || prop === 'selectDistinct') {
        return () => {
          const idx = callIndex++;
          const result = mockDbResults[idx] ?? [];
          return makeChain(result, idx);
        };
      }
      return undefined;
    },
  });

  return { db: dbProxy };
});

vi.mock('resend', () => {
  const send = vi.fn().mockResolvedValue({ id: 'mock-email-id' });
  return {
    Resend: function MockResend(this: { emails: { send: typeof send } }) {
      this.emails = { send };
    },
  };
});

vi.mock('@react-email/components', async (importOriginal) => {
  const original = await importOriginal<typeof import('@react-email/components')>();
  return { ...original, render: vi.fn().mockResolvedValue('<html>digest</html>') };
});

vi.mock('@/emails/church-digest', () => ({
  default: vi.fn().mockReturnValue(null),
}));

// Import AFTER mocks
import { GET } from './route';
import ChurchDigestEmail from '@/emails/church-digest';

function makeRequest(secret?: string): NextRequest {
  const headers: Record<string, string> = {};
  if (secret !== undefined) {
    headers['authorization'] = `Bearer ${secret}`;
  }
  return new NextRequest('http://localhost/api/cron/church-digest', { headers });
}

describe('GET /api/cron/church-digest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDbResults = [];
    callIndex = 0;
    for (const k of Object.keys(whereBySelect)) delete whereBySelect[Number(k)];
    process.env.CRON_SECRET = 'test-secret';
  });

  it('returns 401 when no authorization header is provided', async () => {
    const req = makeRequest();
    const res = await GET(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).toEqual({ error: 'Unauthorized' });
  });

  it('returns 401 when authorization header has wrong secret', async () => {
    const req = makeRequest('wrong-secret');
    const res = await GET(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body).toEqual({ error: 'Unauthorized' });
  });

  it('returns { sent: 0 } when no churches have admins or pastors', async () => {
    // selectDistinct adminRows → empty
    mockDbResults = [[]];
    const req = makeRequest('test-secret');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ sent: 0 });
  });

  it('returns { sent: 1 } on success with one church and one admin', async () => {
    const churchId = 'church-uuid-1';

    // DB call order (see route.ts):
    // 0: selectDistinct adminRows       → [{ churchId }]
    // 1: select churchRows              → [{ id, name, slug }]
    // 2: newPrayers count               → [{ val: 5 }]
    // 3: answeredPrayers count          → [{ val: 2 }]
    // 4: newMembers count               → [{ val: 3 }]
    // 5: flaggedCount                   → [{ val: 1 }]
    // 6: churchPrayers ids              → [{ id: 'p1' }]
    // 7: totalInteractions count        → [{ val: 10 }]
    // 8: topPrayers                     → [{ content, category, prayedCount }]
    // 9: adminEmails                    → [{ email }]
    mockDbResults = [
      [{ churchId }],
      [{ id: churchId, name: 'Grace Church', slug: 'grace-church' }],
      [{ val: 5 }],
      [{ val: 2 }],
      [{ val: 3 }],
      [{ val: 1 }],
      [{ id: 'p1' }],
      [{ val: 10 }],
      [{ content: 'Heal my family', category: 'family', prayedCount: 4 }],
      [{ email: 'pastor@grace.org' }],
    ];

    const req = makeRequest('test-secret');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ sent: 1 });

    // The dashboard route is /church/[slug]; a church id there 404s (pj-s28-11).
    const props = vi.mocked(ChurchDigestEmail).mock.calls[0][0] as { digestUrl: string };
    expect(props.digestUrl).toMatch(/\/church\/grace-church\/dashboard$/);
    expect(props.digestUrl).not.toContain(churchId);
  });
});

/**
 * pj-s28-17 (reviewer R2 sweep): the digest quotes the church's top three
 * prayers to admins and pastors, but picked them by church_id alone, so a
 * group prayer or one removed by moderation could be quoted in the email.
 */
describe('church digest quotes only prayers still on view (pj-s28-17)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    callIndex = 0;
    for (const k of Object.keys(whereBySelect)) delete whereBySelect[Number(k)];
    process.env.CRON_SECRET = 'test-secret';
  });

  it('top prayers query filters on status, group and moderation', async () => {
    const churchId = 'church-uuid-1';
    mockDbResults = [
      [{ churchId }],
      [{ id: churchId, name: 'Grace Church', slug: 'grace-church' }],
      [{ val: 0 }],
      [{ val: 0 }],
      [{ val: 0 }],
      [{ val: 0 }],
      [{ id: 'p1' }],
      [{ val: 1 }],
      [{ content: 'Heal my family', category: 'family', prayedCount: 1 }],
      [{ email: 'pastor@grace.org' }],
    ];
    await GET(makeRequest('test-secret'));

    const topQuery = whereBySelect[8] as SQL; // 8: topPrayers
    const { sql: text, params } = new PgDialect().sqlToQuery(topQuery);
    const sqlText = text.replace(/\s+/g, ' ');
    expect(sqlText).toContain('"prayers"."church_id" = $');
    expect(sqlText).toContain('"prayers"."status" in ($');
    expect(params).toEqual(expect.arrayContaining([churchId, 'active', 'answered']));
    expect(sqlText).toContain('"prayers"."group_id" is null');
    expect(sqlText).toContain(`not exists (select 1 from "reports"`);
    expect(sqlText).toContain(`"reports"."status" = 'reviewed'`);
  });
});
