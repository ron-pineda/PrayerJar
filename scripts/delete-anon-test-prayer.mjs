/**
 * Remove one test prayer that was posted while signed out.
 *
 * A signed-out prayer has author_id NULL, so it never shows in My Prayers and
 * its author cannot delete it (pj-s29-anon-delete). Destructive: it refuses to
 * run unless exactly one prayer matches the text AND has no author. Mirrors
 * prayerDeletionCleanup in src/services/prayer.service.ts.
 *
 * Usage:
 *   node --env-file=.env.local scripts/delete-anon-test-prayer.mjs          # dry run
 *   node --env-file=.env.local scripts/delete-anon-test-prayer.mjs --commit # execute
 */
import { neon } from '@neondatabase/serverless';

const COMMIT = process.argv.includes('--commit');
const TEXT = 'im new in the faith. help me in my unbelief';
const sql = neon(process.env.DATABASE_URL);

async function main() {
  const rows = await sql`
    select id, author_id is null as signed_out, prayer_count, created_at, image_url, audio_url
    from prayers where trim(content) = ${TEXT}`;
  if (rows.length !== 1) throw new Error(`expected exactly 1 matching prayer, found ${rows.length}. Nothing changed.`);
  const [p] = rows;
  if (!p.signed_out) throw new Error('this prayer belongs to an account. Nothing changed; tell Claude.');
  if (p.image_url || p.audio_url) throw new Error('this prayer has a photo or audio file. Nothing changed; tell Claude.');

  const msgs = (await sql`select count(*)::int c from prayer_interactions where prayer_id = ${p.id} and message is not null`)[0].c;
  const before = (await sql`select count(*)::int c from prayers`)[0].c;
  console.log(`Found: "${TEXT}"`);
  console.log(`  posted ${p.created_at.toISOString()}, signed out, ${p.prayer_count} prayer(s), ${msgs} message(s) of support`);

  if (!COMMIT) return console.log('\nDRY RUN: nothing deleted. Add --commit to delete it.');

  await sql.transaction([
    sql`delete from notifications where related_prayer_id = ${p.id}
        or related_interaction_id in (select id from prayer_interactions where prayer_id = ${p.id})`,
    sql`update reports set interaction_id = null
        where interaction_id in (select id from prayer_interactions where prayer_id = ${p.id})`,
    sql`update reports set prayer_id = null where prayer_id = ${p.id}`,
    sql`delete from prayers where id = ${p.id} and author_id is null`,
  ]);

  const after = (await sql`select count(*)::int c from prayers`)[0].c;
  if (after !== before - 1) throw new Error(`expected ${before - 1} prayers, found ${after}. Tell Claude.`);
  console.log(`\nOK: deleted. ${after} prayers remain (was ${before}).`);
}

main().catch((e) => {
  console.error('STOPPED:', e.message);
  process.exit(1);
});
