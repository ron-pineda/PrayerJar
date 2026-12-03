/**
 * Regression guard for pj-s28-10.
 *
 * "Remove Content" in the admin report queue (rejectContent) sets the prayer
 * to status 'expired', the same status an ordinary expiry produces. renewPrayer
 * only refused answered prayers, so an author could renew moderated content
 * straight back onto the wall (PATCH /api/v1/prayers/[id] {action:'renew'} or
 * renewPrayerAction). markPrayerAnswered had no guard either, so answering a
 * removed prayer put it on the praise wall.
 *
 * The marker is the report row: 'reviewed' now means "content removed" only,
 * and the keep-content outcome writes 'dismissed'. These tests pin both sides:
 *   - the moderation service writes the marker the guard reads, and
 *   - the author-facing UPDATEs carry a NOT EXISTS on that marker.
 *
 * The db is mocked, so each UPDATE's WHERE clause is captured and rendered to
 * SQL. (A mocked `returning: []` would prove nothing: the mock ignores the
 * filter.)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

vi.mock('@/db', () => ({ db: {} }));
vi.mock('@/services/ai.service', () => ({
  categorizePrayer: vi.fn(),
  moderateContent: vi.fn(),
}));

import { renewPrayer, markPrayerAnswered } from './prayer.service';
import { approveReport, rejectContent, dismissReport } from './moderation.service';
import { db } from '@/db';

const dbMock = db as unknown as Record<string, unknown>;
const dialect = new PgDialect();

type Captured = { table: string; set: Record<string, unknown>; where: SQL };
let updates: Captured[] = [];

function tableName(table: unknown): string {
  return (table as Record<symbol, string>)[Symbol.for('drizzle:Name')];
}

/** Records every db.update(...).set(...).where(...) and resolves `returning` with `rows`. */
function installUpdateMock(rows: unknown[] = []) {
  updates = [];
  dbMock.update = vi.fn((table: unknown) => ({
    set: (set: Record<string, unknown>) => ({
      where: (where: SQL) => {
        updates.push({ table: tableName(table), set, where });
        const result = Promise.resolve(undefined) as Promise<unknown> & {
          returning: () => Promise<unknown[]>;
        };
        result.returning = async () => rows;
        return result;
      },
    }),
  }));
}

function rendered(cond: SQL) {
  return dialect.sqlToQuery(cond);
}

/** The guard: no report on this same prayer row with status 'reviewed'. */
function expectModerationGuard(cond: SQL) {
  const sqlText = rendered(cond).sql.replace(/\s+/g, ' ');
  expect(sqlText).toMatch(
    /not exists \(select 1 from "reports" where "reports"\."prayer_id" = "prayers"\."id" and "reports"\."status" = 'reviewed'\)/
  );
}

describe('renewPrayer refuses prayers removed by moderation (pj-s28-10)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('excludes any prayer with a removal (reviewed) report', async () => {
    installUpdateMock([]);

    await expect(renewPrayer('moderated-1', 'author-1')).resolves.toBeNull();

    expect(updates).toHaveLength(1);
    expect(updates[0].table).toBe('prayers');
    expectModerationGuard(updates[0].where);
  });

  it('still renews an ordinary expired prayer: only answered and moderated rows are excluded', async () => {
    installUpdateMock([{ id: 'expired-1', status: 'active' }]);

    const result = await renewPrayer('expired-1', 'author-1');

    expect(result).toEqual({ id: 'expired-1', status: 'active' });
    expect(updates[0].set.status).toBe('active');
    const { sql: sqlText, params } = rendered(updates[0].where);
    // The status filter is `<> 'answered'`, so status 'expired' is renewable.
    expect(sqlText).toContain('"prayers"."status" <> $');
    expect(params).toContain('answered');
    expect(params).not.toContain('expired');
    expect(sqlText).not.toMatch(/"prayers"\."status" = /);
  });
});

describe('markPrayerAnswered refuses prayers removed by moderation (pj-s28-10)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('excludes any prayer with a removal (reviewed) report', async () => {
    installUpdateMock([]);

    await expect(markPrayerAnswered('moderated-1', 'author-1', 'thank you')).resolves.toBeNull();

    expect(updates[0].table).toBe('prayers');
    expect(updates[0].set.status).toBe('answered');
    expectModerationGuard(updates[0].where);
  });
});

describe('report status is the removal marker the guard reads', () => {
  beforeEach(() => vi.clearAllMocks());

  it('rejectContent (Remove Content) expires the prayer and marks the report reviewed', async () => {
    dbMock.select = vi.fn(() => ({
      from: () => ({
        where: () => ({
          limit: async () => [{ id: 'r1', prayerId: 'p1', interactionId: null }],
        }),
      }),
    }));
    installUpdateMock();

    await rejectContent('r1');

    const prayerUpdate = updates.find((u) => u.table === 'prayers');
    const reportUpdate = updates.find((u) => u.table === 'reports');
    expect(prayerUpdate?.set).toEqual({ status: 'expired' });
    expect(reportUpdate?.set).toEqual({ status: 'reviewed' });
  });

  it('approveReport (Dismiss Report, Keep Content) does NOT write the removal marker', async () => {
    installUpdateMock();

    await approveReport('r2');

    expect(updates).toHaveLength(1);
    expect(updates[0].table).toBe('reports');
    expect(updates[0].set).toEqual({ status: 'dismissed' });
  });

  it('dismissReport does NOT write the removal marker', async () => {
    installUpdateMock();

    await dismissReport('r3');

    expect(updates[0].set).toEqual({ status: 'dismissed' });
  });
});
