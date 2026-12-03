/**
 * One-time hide of prayers past the old 30-day promise (pj-s28-09).
 *
 * Context: commit b980265 (pj-s28-07) made wall visibility status-only — a
 * prayer no longer silently drops off /browse, /pray and the homepage when its
 * `expires_at` passes. That is the rule going forward (owner decision). But
 * prayers posted while the site still promised "your prayer stays up for 30
 * days" were written under that promise; they must not reappear now that the
 * read filter is gone.
 *
 * This applies the old expiry rule exactly once — the same statement as
 * `expireOverduePrayers` in src/services/prayer.service.ts:
 *
 *   UPDATE prayers SET status = 'expired'
 *    WHERE status = 'active' AND expires_at < <cutoff>
 *
 * The cutoff is read from the database once and reused for every query, so
 * the dry-run list, the update and the checks all agree (each Neon HTTP call
 * is its own transaction, so NOW() would differ between calls).
 *
 * Only touches rows with status='active'. Answered prayers are never altered.
 * Prayers whose expires_at is still in the future are never altered.
 * Authors can no longer renew a hidden prayer from the UI; they email us, as
 * the privacy page says.
 *
 * Usage:
 *   node --env-file=.env.local scripts/hide-past-due-prayers.mjs          # dry run
 *   node --env-file=.env.local scripts/hide-past-due-prayers.mjs --commit # execute
 */
import { neon } from '@neondatabase/serverless';

const COMMIT = process.argv.includes('--commit');
const sql = neon(process.env.DATABASE_URL);

async function statusCounts() {
  const rows = await sql`select status, count(*)::int c from prayers group by status order by status`;
  return rows;
}

function countOf(rows, status) {
  return rows.find((r) => r.status === status)?.c ?? 0;
}

async function main() {
  const [{ cutoff }] = await sql`select now()::text as cutoff`;
  console.log(`cutoff (db now): ${cutoff}`);

  const before = await statusCounts();
  console.log('prayer status before:');
  for (const r of before) console.log(`  ${r.status}: ${r.c}`);
  const answeredBefore = countOf(before, 'answered');
  console.log(`answered prayers: ${answeredBefore} (will not be touched)`);

  const pastDue = await sql`
    select id,
           to_char(created_at, 'YYYY-MM-DD HH24:MI') as created,
           to_char(expires_at, 'YYYY-MM-DD HH24:MI') as expires,
           left(content, 40) as preview
      from prayers
     where status = 'active' and expires_at < ${cutoff}::timestamptz
     order by created_at`;

  // Snapshot the ids of active prayers that are NOT past due, so the commit
  // path can prove none of them changed (an id check, not a count, so a prayer
  // posted mid-run cannot cause a false failure).
  const futureActive = await sql`
    select id from prayers
     where status = 'active' and expires_at >= ${cutoff}::timestamptz`;
  const futureIds = futureActive.map((r) => r.id);
  console.log(`active prayers still within 30 days: ${futureIds.length} (will not be touched)`);

  if (pastDue.length === 0) {
    console.log('\nNothing to hide — no active prayer is past its expires_at.');
    return;
  }

  console.log(`\n${pastDue.length} active prayer(s) past the old 30-day promise would be set to expired:`);
  for (const p of pastDue) {
    // Dates are formatted in SQL: expires_at is a timestamp without time zone,
    // and the JS driver would read it as local time.
    console.log(`  ${p.id}  created ${p.created}  expires ${p.expires}  ${String(p.preview).replace(/\s+/g, ' ')}…`);
  }

  if (!COMMIT) {
    console.log('\nDRY RUN — nothing changed. Re-run with --commit to hide these prayers.');
    return;
  }

  const updated = await sql`
    update prayers
       set status = 'expired'
     where status = 'active'
       and expires_at < ${cutoff}::timestamptz
    returning id, (expires_at < ${cutoff}::timestamptz) as before_cutoff`;

  console.log(`\nhid ${updated.length} prayer(s)`);

  let failed = false;

  // Compared in SQL, not JS: expires_at has no time zone, so a JS Date
  // comparison would shift by the local offset.
  const outOfRange = updated.filter((r) => r.before_cutoff !== true);
  if (outOfRange.length > 0) {
    console.error(`\nERROR: ${outOfRange.length} updated row(s) had expires_at >= cutoff:`);
    for (const r of outOfRange) console.error(`  ${r.id}`);
    failed = true;
  }

  const after = await statusCounts();
  console.log('prayer status after:');
  for (const r of after) console.log(`  ${r.status}: ${r.c}`);

  const answeredAfter = countOf(after, 'answered');
  if (answeredAfter !== answeredBefore) {
    console.error(`\nERROR: answered count changed (${answeredBefore} -> ${answeredAfter}). Investigate immediately.`);
    failed = true;
  }

  if (futureIds.length > 0) {
    const stillActive = await sql`
      select id from prayers where status = 'active' and id = any(${futureIds}::uuid[])`;
    const stillActiveSet = new Set(stillActive.map((r) => r.id));
    const changed = futureIds.filter((id) => !stillActiveSet.has(id));
    if (changed.length > 0) {
      console.error(`\nERROR: ${changed.length} prayer(s) with expires_at >= cutoff are no longer active:`);
      for (const id of changed) console.error(`  ${id}`);
      failed = true;
    }
  }

  if (failed) process.exit(1);

  console.log('\nOK — past-due prayers hidden; answered and within-30-day prayers untouched.');
}

main().catch((e) => {
  console.error('ERR', e.message);
  process.exit(1);
});
