/**
 * Regression guard for pj-s28-13: account deletion.
 *
 * DELETE /api/v1/account/delete ran a bare `DELETE FROM users`. Postgres
 * refused it for any user with a prayer, an interaction or a report, since
 * those references are ON DELETE NO ACTION, while the dialog promised to
 * delete "all your prayer requests, messages, and activity".
 *
 * The first block reads the drizzle schema and fails when a foreign key
 * appears that the account deletion does not cover, so the next table that
 * references users cannot quietly break this again.
 *
 * `@/db` is a real drizzle neon-http instance with a dummy URL, so statements
 * render exactly as sent. It never connects: `batch` is a spy.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getTableConfig, PgTable, type PgColumn } from 'drizzle-orm/pg-core';
import { is } from 'drizzle-orm';
import * as schema from '@/db/schema';

vi.mock('@/db', async () => {
  const { drizzle } = await import('drizzle-orm/neon-http');
  const { neon } = await import('@neondatabase/serverless');
  const s = await import('@/db/schema');
  const real = drizzle(neon('postgresql://user:password@localhost/unit_test_never_connects'), { schema: s });
  return { db: Object.assign(real, { batch: vi.fn() }) };
});
vi.mock('@/services/ai.service', () => ({
  categorizePrayer: vi.fn(),
  moderateContent: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({ auth: vi.fn() }));
vi.mock('@vercel/blob', () => ({ del: vi.fn() }));

import { accountDeletionStatements, deleteUserAccount } from './account.service';
import { DELETE } from '@/app/api/v1/account/delete/route';
import { auth } from '@/lib/auth';
import { db } from '@/db';
import { del } from '@vercel/blob';

const batchMock = db.batch as unknown as ReturnType<typeof vi.fn>;
const USER = '00000000-0000-0000-0000-0000000000aa';

/**
 * References accountDeletionStatements handles explicitly, keyed
 * "source_table.column". Each is either NO ACTION (Postgres would refuse the
 * delete), SET NULL on a NOT NULL column (same), or a cascade that would do
 * harm. Adding an FK to a deleted table means adding it here AND handling it.
 */
const HANDLED: Record<string, string> = {
  // -> users
  'prayers.author_id': 'prayers deleted with prayerDeletionCleanup',
  'prayer_interactions.user_id': 'interactions deleted, their notifications/reports cleared first',
  'reports.reporter_id': 'reporter nulled; report kept as moderation history',
  'salvation_decisions.user_id': 'deleted (holds the name the user gave)',
  'prayer_flags.reviewed_by': 'nulled',
  'testimony_approvals.reviewed_by': 'nulled',
  'testimony_approvals.submitted_by': 'deleted (NOT NULL)',
  'event_prayers.moderated_by': 'nulled',
  'events.created_by': 'deleted (NOT NULL)',
  'pastoral_notes.author_id': 'deleted (NOT NULL)',
  'prayer_assignments.assigned_to': 'deleted (NOT NULL)',
  'prayer_assignments.assigned_by': 'deleted (NOT NULL)',
  'church_legal_acceptances.user_id': 'deleted (SET NULL on a NOT NULL column)',
  'groups.created_by': 'cascade would publish group prayers: ownership transferred or dead-group prayers deleted',
  'churches.created_by': 'cascade would delete the church: transferred to another admin/pastor when one exists',
  'church_members.user_id': 'membership rows deleted explicitly',
  // -> prayers / prayer_interactions (via prayerDeletionCleanup)
  'notifications.related_prayer_id': 'deleted',
  'notifications.related_interaction_id': 'deleted',
  'reports.prayer_id': 'unlinked',
  'reports.interaction_id': 'unlinked',
  // -> event_licenses (cascaded from users)
  'events.event_license_id': 'unlinked',
};

type Fk = { source: string; column: string; notNull: boolean; target: string; onDelete: string };

function schemaForeignKeys(): Fk[] {
  const fks: Fk[] = [];
  for (const value of Object.values(schema)) {
    if (!is(value, PgTable)) continue;
    const config = getTableConfig(value);
    for (const fk of config.foreignKeys) {
      const ref = fk.reference();
      const col = ref.columns[0] as PgColumn;
      fks.push({
        source: config.name,
        column: col.name,
        notNull: col.notNull,
        target: getTableConfig(ref.foreignTable).name,
        onDelete: fk.onDelete ?? 'no action',
      });
    }
  }
  return fks;
}

/** Every table whose rows can disappear when a user is deleted. */
function tablesDeletedWithUser(fks: Fk[]): Set<string> {
  const deleted = new Set(['users', 'prayers', 'prayer_interactions']);
  let grew = true;
  while (grew) {
    grew = false;
    for (const fk of fks) {
      if (fk.onDelete === 'cascade' && deleted.has(fk.target) && !deleted.has(fk.source)) {
        deleted.add(fk.source);
        grew = true;
      }
    }
  }
  return deleted;
}

function renderedBatch(): string[] {
  expect(batchMock).toHaveBeenCalledTimes(1);
  const items = batchMock.mock.calls[0][0] as { toSQL: () => { sql: string } }[];
  return items.map((q) => q.toSQL().sql.replace(/\s+/g, ' '));
}

describe('every foreign key into deleted rows is covered (pj-s28-13)', () => {
  const fks = schemaForeignKeys();
  const deleted = tablesDeletedWithUser(fks);

  it('finds the schema references (sanity check on the reader)', () => {
    expect(fks.length).toBeGreaterThan(50);
    expect(deleted.has('accounts')).toBe(true);
    expect(deleted.has('sessions')).toBe(true);
    expect(deleted.has('event_licenses')).toBe(true);
  });

  it('has no unhandled NO ACTION reference, and no SET NULL on a NOT NULL column', () => {
    const unhandled = fks
      .filter((fk) => deleted.has(fk.target))
      .filter((fk) => {
        const key = `${fk.source}.${fk.column}`;
        if (key in HANDLED) return false;
        if (fk.onDelete === 'cascade') return false;
        if (fk.onDelete === 'set null' && !fk.notNull) return false;
        return true;
      })
      .map((fk) => `${fk.source}.${fk.column} -> ${fk.target} (on delete ${fk.onDelete}${fk.notNull ? ', not null' : ''})`);

    expect(unhandled).toEqual([]);
  });

  it('lists only references that exist (no stale HANDLED entries)', () => {
    const real = new Set(fks.map((fk) => `${fk.source}.${fk.column}`));
    expect(Object.keys(HANDLED).filter((k) => !real.has(k))).toEqual([]);
  });

  it('sends a statement for every HANDLED reference', async () => {
    batchMock.mockResolvedValue([[{ id: USER }]]);
    await deleteUserAccount(USER);
    const stmts = renderedBatch();

    const missing = Object.keys(HANDLED).filter((key) => {
      const [table, column] = key.split('.');
      return !stmts.some((s) => s.includes(`"${table}"."${column}"`));
    });
    expect(missing).toEqual([]);
  });
});

describe('deleteUserAccount statement order (pj-s28-13)', () => {
  beforeEach(() => vi.clearAllMocks());

  function indexOf(stmts: string[], pattern: RegExp) {
    const i = stmts.findIndex((s) => pattern.test(s));
    expect(i, `no statement matches ${pattern}`).toBeGreaterThanOrEqual(0);
    return i;
  }

  it('deletes the user last, in a single batch', async () => {
    batchMock.mockResolvedValue([[{ id: USER }]]);
    await expect(deleteUserAccount(USER)).resolves.toBe(true);

    const stmts = renderedBatch();
    expect(stmts[stmts.length - 1]).toMatch(/^delete from "users" where "users"\."id" = \$1 returning "id"$/);
    expect(stmts.filter((s) => s.startsWith('delete from "users"'))).toHaveLength(1);
  });

  it('clears blocking rows before deleting prayers and interactions', async () => {
    batchMock.mockResolvedValue([[{ id: USER }]]);
    await deleteUserAccount(USER);
    const stmts = renderedBatch();

    const delPrayers = indexOf(stmts, /^delete from "prayers"/);
    const delInteractions = indexOf(stmts, /^delete from "prayer_interactions"/);
    const delUser = indexOf(stmts, /^delete from "users"/);

    // Cleanup for the user's prayers comes first.
    expect(indexOf(stmts, /^delete from "notifications" where \("notifications"\."related_prayer_id" in/)).toBeLessThan(delPrayers);
    expect(indexOf(stmts, /^update "reports" set "prayer_id"/)).toBeLessThan(delPrayers);
    expect(indexOf(stmts, /^update "reports" set "interaction_id"/)).toBeLessThan(delPrayers);

    // Cleanup for the user's interactions on other prayers precedes their delete.
    const interNotif = stmts.findIndex(
      (s, i) => i > delPrayers && /^delete from "notifications" where "notifications"\."related_interaction_id" in/.test(s)
    );
    const interReports = stmts.findIndex(
      (s, i) => i > delPrayers && /^update "reports" set "interaction_id"/.test(s)
    );
    expect(interNotif).toBeGreaterThan(delPrayers);
    expect(interNotif).toBeLessThan(delInteractions);
    expect(interReports).toBeLessThan(delInteractions);

    expect(delInteractions).toBeLessThan(delUser);
  });

  it('deletes the user\'s prayers and any left in a group that dies with them', async () => {
    batchMock.mockResolvedValue([[{ id: USER }]]);
    await deleteUserAccount(USER);
    const del = renderedBatch().find((s) => s.startsWith('delete from "prayers"'))!;

    expect(del).toContain('"prayers"."author_id" = $');
    expect(del).toMatch(/"prayers"\."group_id" in \(select "groups"\."id" from "groups" where "groups"\."created_by" = \$\d+ and not exists \(select 1 from "group_members"/);
  });

  it('hands surviving groups and churches to another member before the user goes', async () => {
    batchMock.mockResolvedValue([[{ id: USER }]]);
    await deleteUserAccount(USER);
    const stmts = renderedBatch();
    const delUser = stmts.length - 1;

    const promote = indexOf(stmts, /^update "group_members" set "role" = \$1/);
    const groupTransfer = indexOf(stmts, /^update "groups" set "created_by" = \(select "group_members"\."user_id"/);
    const churchTransfer = indexOf(stmts, /^update "churches" set "created_by" = \(select "church_members"\."user_id"/);

    expect(stmts[churchTransfer]).toContain("in ('admin', 'pastor')");
    expect(promote).toBeLessThan(delUser);
    expect(groupTransfer).toBeLessThan(delUser);
    expect(churchTransfer).toBeLessThan(indexOf(stmts, /^delete from "church_members"/));
  });

  it('keeps reports but drops the reporter', async () => {
    batchMock.mockResolvedValue([[{ id: USER }]]);
    await deleteUserAccount(USER);
    const stmts = renderedBatch();
    expect(stmts.some((s) => s.startsWith('delete from "reports"'))).toBe(false);
    indexOf(stmts, /^update "reports" set "reporter_id" = \$1 where "reports"\."reporter_id" = \$2$/);
  });

  it('builds statements without touching the database', () => {
    expect(accountDeletionStatements(USER).length).toBeGreaterThan(20);
    expect(batchMock).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/v1/account/delete (pj-s28-13)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('401s without a session', async () => {
    vi.mocked(auth).mockResolvedValue(null as never);
    const res = await DELETE();
    expect(res.status).toBe(401);
    expect(batchMock).not.toHaveBeenCalled();
  });

  it('returns 500 with a plain message when the batch fails', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(auth).mockResolvedValue({ user: { id: USER } } as never);
    batchMock.mockRejectedValue(new Error('violates foreign key constraint'));

    const res = await DELETE();
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toMatch(/could not delete your account/i);
    expect(body.error).not.toMatch(/foreign key/i);
    err.mockRestore();
  });

  it('returns ok after the batch succeeds', async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: USER } } as never);
    batchMock.mockResolvedValue([[{ id: USER }]]);
    const res = await DELETE();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});

/**
 * pj-s28-08 (reviewer R3): deleting the account deleted the user's prayer
 * rows but left their photos, audio and video on Vercel Blob. After the
 * batch succeeds, the media URLs returned by the prayer DELETE are removed.
 */
describe('deleteUserAccount removes the deleted prayers\' media (pj-s28-08)', () => {
  const IMG = 'https://abc123.public.blob.vercel-storage.com/prayers/1.webp';
  const VIDEO = 'https://abc123.public.blob.vercel-storage.com/videos/2.mp4';

  /** Batch results with `prayerRows` at the prayer DELETE and `userRows` last. */
  function resolveBatch(prayerRows: unknown[], userRows: unknown[]) {
    batchMock.mockImplementation(async (items: { toSQL: () => { sql: string } }[]) =>
      items.map((q, i) => {
        if (i === items.length - 1) return userRows;
        return q.toSQL().sql.startsWith('delete from "prayers"') ? prayerRows : [];
      })
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(del).mockResolvedValue(undefined);
  });

  it('returns the media URLs from the prayer DELETE', async () => {
    resolveBatch([], [{ id: USER }]);
    await deleteUserAccount(USER);
    const delPrayers = renderedBatch().find((s) => s.startsWith('delete from "prayers"'))!;
    expect(delPrayers).toMatch(/returning "image_url", "audio_url", "video_url"$/);
  });

  it('deletes the media of every deleted prayer after the batch succeeds', async () => {
    resolveBatch(
      [
        { imageUrl: IMG, audioUrl: null, videoUrl: null },
        { imageUrl: null, audioUrl: null, videoUrl: VIDEO },
      ],
      [{ id: USER }]
    );
    await expect(deleteUserAccount(USER)).resolves.toBe(true);
    expect(vi.mocked(del)).toHaveBeenCalledWith([IMG, VIDEO]);
  });

  it('does not touch Blob when there was no such user', async () => {
    resolveBatch([{ imageUrl: IMG, audioUrl: null, videoUrl: null }], []);
    await expect(deleteUserAccount(USER)).resolves.toBe(false);
    expect(vi.mocked(del)).not.toHaveBeenCalled();
  });

  it('does not touch Blob when the batch fails', async () => {
    batchMock.mockRejectedValue(new Error('boom'));
    await expect(deleteUserAccount(USER)).rejects.toThrow('boom');
    expect(vi.mocked(del)).not.toHaveBeenCalled();
  });

  it('still succeeds when the Blob delete fails', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(del).mockRejectedValue(new Error('blob down'));
    resolveBatch([{ imageUrl: IMG, audioUrl: null, videoUrl: null }], [{ id: USER }]);
    await expect(deleteUserAccount(USER)).resolves.toBe(true);
    err.mockRestore();
  });
});
