/**
 * Read-only. Changes nothing.
 *
 * Until 2026-12-23, deleting a group made its private prayers public. The link
 * to the group is gone, so nothing proves which prayers those were. This lists
 * public prayers from an account with no tags and no verse, because a group
 * prayer was never given either. An ordinary prayer posted while the AI was
 * down looks the same, so a match is only a "maybe". Editing or answering can
 * add a name, photo or urgent mark, so those are not used to rule one out.
 *
 * Prints links and dates, never the words or who wrote them.
 *
 * Usage: node --env-file=.env.local scripts/check-deleted-group-prayers.mjs
 */
import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.DATABASE_URL);

try {
  const [{ groups, group_prayers, public_prayers }] = await sql`
    select (select count(*)::int from groups) groups,
           (select count(*)::int from prayers where group_id is not null) group_prayers,
           (select count(*)::int from prayers where group_id is null and status in ('active', 'answered')) public_prayers`;
  const maybe = await sql`
    select id, status, created_at::date::text as day from prayers p
    where group_id is null and status in ('active', 'answered') and author_id is not null
      and suggested_verse is null and cardinality(tags) = 0
      and not exists (select 1 from reports r where r.prayer_id = p.id and r.status = 'reviewed')
    order by created_at`;

  console.log(`Groups now: ${groups}. Prayers still inside a group: ${group_prayers}. Public prayers: ${public_prayers}.`);
  if (maybe.length === 0) {
    console.log("\nNone found. This check can't prove there were none, but nothing looks like one.");
  } else {
    console.log(`\n${maybe.length} public prayer(s) could have come from a deleted group. Open each one and see if you recognise it:`);
    for (const p of maybe) console.log(`  ${p.day}  ${p.status}  https://prayerjar.org/p/${p.id}`);
  }
  console.log('\nNothing was changed.');
} catch (e) {
  console.error('STOPPED:', e.message);
  process.exitCode = 1;
}
