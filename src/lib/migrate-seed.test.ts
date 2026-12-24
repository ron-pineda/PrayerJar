import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { rowsToSeed } from '../../scripts/migrate-deploy.mjs';

const journal = JSON.parse(readFileSync('src/db/migrations/meta/_journal.json', 'utf8')).entries as { tag: string; when: number }[];
const rows = journal.map((e) => ({ tag: e.tag, hash: 'x', created_at: e.when }));
const at = (tag: string) => rows.find((r) => r.tag.startsWith(tag))!.created_at;

describe('what the deploy script may record without running (pj-s28-20)', () => {
  it('never records a new database change as done', () => {
    expect(rowsToSeed(rows, at('0033'))).toEqual([]);
    expect(rowsToSeed(rows, at('0031')).map((r: { tag: string }) => r.tag)).not.toContain('0034_prayer_display_name');
    expect(rowsToSeed(rows, 0).map((r: { tag: string }) => r.tag)).not.toContain('0034_prayer_display_name');
  });

  it('still records the ones that were applied by hand', () => {
    expect(rowsToSeed(rows, at('0031')).map((r: { tag: string }) => r.tag)).toEqual(['0032_church_admin_drip', '0033_user_signup_attribution']);
  });

  it('has every newer change waiting to run, each later than the one before and none in the future', () => {
    const newer = rows.filter((r) => r.created_at > at('0033'));
    expect(newer.map((r) => r.tag)).toEqual(['0034_prayer_display_name', '0035_prayer_updates', '0036_email_defaults']);
    expect(newer[1].created_at).toBeGreaterThan(newer[0].created_at);
    expect(newer[2].created_at).toBeGreaterThan(newer[1].created_at);
    expect(newer[2].created_at).toBeLessThan(Date.now());
  });
});
