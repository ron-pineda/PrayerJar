/**
 * Regression guard for public single-prayer reads (pj-s28-14, pj-s28-15).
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

import {
  getPublicPrayerById,
  getPrayerById,
  getTestimonyById,
  getAnsweredPrayers,
  getAnsweredPrayersFiltered,
} from './prayer.service';
import { getPrayersUserPrayedFor } from './interaction.service';
import { getAdoptedPrayers } from './adoption.service';
import { db } from '@/db';

const dbMock = db as unknown as Record<string, unknown>;
const dialect = new PgDialect();
const ID = '0b0e3c1e-7f3a-4c0e-9a57-3f1a7c1d2e3f';
let whereClauses: SQL[] = [];

function installDbMock(rows: unknown[]) {
  whereClauses = [];
  const chain: Record<string, unknown> = {};
  for (const method of ['select', 'from', 'orderBy', 'limit', 'innerJoin', 'groupBy']) {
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

describe('a mistyped link is simply not found', () => {
  it.each([['prayer', getPublicPrayerById], ['answered story', getTestimonyById]])('%s', async (_name, read) => {
    installDbMock([{ id: 'p1' }]);
    expect(await read('not-an-id')).toBeNull();
    expect(dbMock.select).not.toHaveBeenCalled(); // Postgres would refuse it with an error
  });
});

describe('public single-prayer reads exclude group prayers (pj-s28-14)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('getPublicPrayerById requires group_id is null', async () => {
    installDbMock([]);
    await expect(getPublicPrayerById(ID)).resolves.toBeNull();
    expect(rendered(whereClauses[0])).toContain('"prayers"."group_id" is null');
  });

  it('getTestimonyById requires group_id is null', async () => {
    installDbMock([]);
    await expect(getTestimonyById(ID)).resolves.toBeNull();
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

/**
 * pj-s28-15: content removed by moderation stayed readable. "Remove Content"
 * sets the prayer to 'expired' and the report to 'reviewed', but:
 *   - /p/[id] metadata, the OG routes and GET /api/v1/prayers/[id] had no
 *     status check at all,
 *   - /testimony/[id] filtered on answeredAt, which removal leaves set,
 *   - before pj-s28-10 an author could renew or answer removed content back
 *     to active/answered, so status alone does not prove it was not removed.
 */
const MODERATION_GUARD =
  /not exists \(select 1 from "reports" where "reports"\."prayer_id" = "prayers"\."id" and "reports"\."status" = 'reviewed'\)/;

describe('public reads hide content removed by moderation (pj-s28-15)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('getPublicPrayerById: status active/answered, no group, no removal report', async () => {
    installDbMock([]);
    await getPublicPrayerById(ID);
    const { sql, params } = dialect.sqlToQuery(whereClauses[0]);
    const text = sql.replace(/\s+/g, ' ');
    expect(text).toMatch(/"prayers"\."status" in \(\$\d+, \$\d+\)/);
    expect(params).toEqual(expect.arrayContaining(['active', 'answered']));
    expect(params).not.toContain('expired');
    expect(text).toContain('"prayers"."group_id" is null');
    expect(text).toMatch(MODERATION_GUARD);
  });

  it('getTestimonyById: requires status answered, not just answeredAt, and no removal report', async () => {
    installDbMock([]);
    await getTestimonyById(ID);
    const { sql, params } = dialect.sqlToQuery(whereClauses[0]);
    const text = sql.replace(/\s+/g, ' ');
    expect(text).toMatch(/"prayers"\."status" = \$\d+/);
    expect(params).toContain('answered');
    expect(text).toMatch(MODERATION_GUARD);
  });

  it('praise wall queries exclude removed content', async () => {
    installDbMock([]);
    await getAnsweredPrayers();
    await getAnsweredPrayersFiltered('month');
    expect(whereClauses).toHaveLength(2);
    for (const cond of whereClauses) {
      expect(rendered(cond)).toMatch(MODERATION_GUARD);
    }
  });
});

/**
 * pj-s28-17: /testimony/[id] showed "Shared by {first name}" on prayers the
 * author posted anonymously, and the praise wall shipped full rows (authorId,
 * latitude, longitude) to a client component and out of a server action.
 */
const PRIVATE_KEYS = ['authorId', 'latitude', 'longitude', 'country', 'groupId', 'churchId'];

const fullRow = {
  id: 'p1',
  content: 'Healing for my mother',
  category: 'health',
  tags: [],
  isUrgent: false,
  isAnonymous: true,
  status: 'answered',
  suggestedVerse: null,
  imageUrl: null,
  prayerCount: 4,
  createdAt: new Date('2026-01-01'),
  answeredAt: new Date('2026-02-01'),
  testimony: null,
  testimonyStory: 'She recovered.',
  authorId: 'author-secret',
  latitude: 40.7128,
  longitude: -74.006,
  country: 'US',
  groupId: null,
  churchId: null,
  expiresAt: new Date('2026-01-31'),
  videoUrl: null,
  // users columns, for the author lookup in getTestimonyById
  name: 'Ruth Example',
};

describe('testimony respects isAnonymous (pj-s28-17)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('anonymous prayer: no author, and the users table is never queried', async () => {
    installDbMock([{ ...fullRow, isAnonymous: true }]);
    const data = await getTestimonyById(ID);
    expect(data).not.toBeNull();
    expect(data!.author).toBeNull();
    // One select (the testimony); no second select against users.
    expect(dbMock.select).toHaveBeenCalledTimes(1);
  });

  it('no name given: the name on their account is never used', async () => {
    installDbMock([{ ...fullRow, isAnonymous: false, displayName: null }]);
    const data = await getTestimonyById(ID);
    expect(data!.author).toBeNull();
    expect(dbMock.select).toHaveBeenCalledTimes(1);
  });

  it('shows the nickname they chose, never the name on their account', async () => {
    installDbMock([{ ...fullRow, isAnonymous: false, displayName: 'Hopeful' }]);
    const data = await getTestimonyById(ID);
    expect(data!.author?.name).toBe('Hopeful');
    expect(JSON.stringify(data!.author)).not.toContain('Ruth');
  });

  it('keeps the nickname to itself if they are now anonymous', async () => {
    installDbMock([{ ...fullRow, isAnonymous: true, displayName: 'Hopeful' }]);
    expect(JSON.stringify(await getTestimonyById(ID))).not.toContain('Hopeful');
  });

  it('never returns authorId', async () => {
    installDbMock([{ ...fullRow, isAnonymous: false }]);
    const data = await getTestimonyById(ID);
    expect(data).not.toBeNull();
    // Never even asked for: the mock returns every column, so look at the request.
    const asked = vi.mocked(dbMock.select as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(asked).not.toHaveProperty('authorId');
  });
});

describe("lists of other people's prayers carry nothing hidden", () => {
  const hidden = { ...fullRow, isAnonymous: true, displayName: 'Hopeful' };

  it.each([
    ['prayed for', async () => (await getPrayersUserPrayedFor('u1'))[0]],
    ['adopted', async () => (await getAdoptedPrayers('u1'))[0].prayer],
  ])('%s', async (_name, read) => {
    installDbMock([{ prayer: hidden, lastPrayedAt: new Date() }]);
    const row = await read();
    for (const key of PRIVATE_KEYS) expect(row).not.toHaveProperty(key);
    expect(JSON.stringify(row)).not.toMatch(/Hopeful|author-secret/);
  });
});

describe('praise wall returns the public shape (pj-s28-17)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('getAnsweredPrayersFiltered strips authorId, coordinates and scoping ids', async () => {
    installDbMock([fullRow]);
    const rows = await getAnsweredPrayersFiltered('all');
    expect(rows).toHaveLength(1);
    for (const key of PRIVATE_KEYS) expect(rows[0]).not.toHaveProperty(key);
    expect(rows[0]).toMatchObject({ id: 'p1', content: fullRow.content, testimonyStory: 'She recovered.' });
  });
});
