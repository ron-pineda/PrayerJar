import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

let mockDbResults: unknown[][] = [];
let callIndex = 0;
// WHERE condition of each select, keyed by the select's call index.
const whereBySelect: Record<number, unknown> = {};

const { mockSendFn } = vi.hoisted(() => ({
  mockSendFn: vi.fn().mockResolvedValue({ id: 'mock-email-id' }),
}));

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

vi.mock('resend', () => ({
  Resend: function MockResend(this: { emails: { send: typeof mockSendFn } }) {
    this.emails = { send: mockSendFn };
  },
}));

vi.mock('@react-email/components', async (importOriginal) => {
  const original = await importOriginal<typeof import('@react-email/components')>();
  return { ...original, render: vi.fn().mockResolvedValue('<html>morning</html>') };
});

vi.mock('@/emails/morning-email', () => ({
  default: vi.fn().mockReturnValue(null),
}));

vi.mock('@/lib/verses', () => ({
  getDayVerse: vi.fn().mockReturnValue({ text: 'Test verse.', reference: 'Test 1:1' }),
}));

import { GET } from './route';

function makeRequest(secret?: string): NextRequest {
  const headers: Record<string, string> = {};
  if (secret !== undefined) headers['authorization'] = `Bearer ${secret}`;
  return new NextRequest('http://localhost/api/cron/morning-email', { headers });
}

const ELIGIBLE_USER = {
  id: 'user-1',
  email: 'test@example.com',
  name: 'Ron',
  currentStreak: 5,
  quietHoursStart: null,
  quietHoursEnd: null,
  quietHoursTimezone: null,
};

const THREE_PRAYERS = [
  { content: 'Pray for my family', category: 'family', prayerCount: 4 },
  { content: 'Heal my friend', category: 'health', prayerCount: 2 },
  { content: 'Guide my career', category: 'work_career', prayerCount: 1 },
];

describe('GET /api/cron/morning-email', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDbResults = [];
    callIndex = 0;
    for (const k of Object.keys(whereBySelect)) delete whereBySelect[Number(k)];
    process.env.CRON_SECRET = 'test-secret';
    mockSendFn.mockResolvedValue({ id: 'mock-email-id' });
  });

  it('returns 401 when no authorization header is provided', async () => {
    const res = await GET(makeRequest());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
  });

  it('returns 401 when authorization header has wrong secret', async () => {
    const res = await GET(makeRequest('wrong-secret'));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
  });

  it('returns { sent: 0, skipped: 0 } when no eligible users', async () => {
    mockDbResults = [[]];
    const res = await GET(makeRequest('test-secret'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 0, skipped: 0 });
  });

  it('returns { sent: 1, skipped: 0 } for one user with activity', async () => {
    // DB call order:
    // 0: eligibleUsers
    // 1: prayersReceivedCount  (innerJoin query, resolves via .then)
    // 2: encouragementsCount   (innerJoin query, resolves via .then)
    // 3: prayerRows            (.limit(3), resolves via .limit)
    mockDbResults = [
      [ELIGIBLE_USER],
      [{ count: 3 }],
      [{ count: 1 }],
      THREE_PRAYERS,
    ];
    const res = await GET(makeRequest('test-secret'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 1, skipped: 0 });
  });

  it('skips user when inside quiet hours (0–23 UTC covers all hours)', async () => {
    mockDbResults = [
      [{ ...ELIGIBLE_USER, quietHoursStart: 0, quietHoursEnd: 24, quietHoursTimezone: 'UTC' }],
    ];
    const res = await GET(makeRequest('test-secret'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 0, skipped: 1 });
  });

  it('skips user when no active prayers are available', async () => {
    mockDbResults = [
      [ELIGIBLE_USER],
      [{ count: 0 }],
      [{ count: 0 }],
      [],
    ];
    const res = await GET(makeRequest('test-secret'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 0, skipped: 1 });
  });

  it('counts user as skipped when Resend throws', async () => {
    mockSendFn.mockRejectedValueOnce(new Error('Rate limit'));
    mockDbResults = [
      [ELIGIBLE_USER],
      [{ count: 1 }],
      [{ count: 0 }],
      THREE_PRAYERS,
    ];
    const res = await GET(makeRequest('test-secret'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: 0, skipped: 1 });
  });

  it('processes users across multiple batches', async () => {
    // 51 users — ensures the batch loop runs twice
    const users51 = Array.from({ length: 51 }, (_, i) => ({
      ...ELIGIBLE_USER,
      id: `user-${i}`,
      email: `user${i}@example.com`,
    }));

    // Each user needs 3 DB calls: prayersReceivedCount, encouragementsCount, prayerRows
    // Plus 1 for eligibleUsers query = 1 + 51*3 = 154 DB calls total
    mockDbResults = [
      users51,                                        // call 0: eligibleUsers
      ...Array(51).fill(null).flatMap(() => [
        [{ count: 0 }],                               // prayersReceivedCount
        [{ count: 0 }],                               // encouragementsCount
        THREE_PRAYERS,                                 // prayerRows
      ]),
    ];

    const res = await GET(makeRequest('test-secret'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.sent + body.skipped).toBe(51);
    expect(body.sent).toBe(51);
  });
});

/**
 * pj-s28-17 (reviewer R2): the prayers emailed each morning were picked by
 * status = 'active' and author_id <> user only. Group prayers and prayers
 * removed by moderation went out to strangers, and `NULL <> x` is NULL, so
 * author-less prayers were never picked. The query must match the /pray wall.
 */
describe('morning email picks only prayers public on the wall (pj-s28-17)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    callIndex = 0;
    for (const k of Object.keys(whereBySelect)) delete whereBySelect[Number(k)];
    process.env.CRON_SECRET = 'test-secret';
  });

  it('filters on status, group, moderation, and lets author-less prayers through', async () => {
    mockDbResults = [[ELIGIBLE_USER], [{ count: 0 }], [{ count: 0 }], THREE_PRAYERS];
    await GET(makeRequest('test-secret'));

    const prayerQuery = whereBySelect[3] as SQL; // 3: prayerRows
    const { sql: text, params } = new PgDialect().sqlToQuery(prayerQuery);
    const sqlText = text.replace(/\s+/g, ' ');
    expect(sqlText).toContain('"prayers"."status" = $');
    expect(params).toContain('active');
    expect(sqlText).toContain('"prayers"."group_id" is null');
    expect(sqlText).toContain(`not exists (select 1 from "reports"`);
    expect(sqlText).toContain(`"reports"."status" = 'reviewed'`);
    expect(sqlText).toContain('("prayers"."author_id" is null or "prayers"."author_id" <> $');
    expect(params).toContain('user-1');
  });
});
