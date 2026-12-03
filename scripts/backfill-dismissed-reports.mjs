/**
 * One-time backfill: reports kept by an admin but stored as 'reviewed'
 * (pj-s28-16).
 *
 * Context: since pj-s28-10 (8428ebf), reports.status = 'reviewed' means one
 * thing only, "an admin pressed Remove Content", and renewPrayer,
 * markPrayerAnswered and every public read (pj-s28-15) treat a prayer with a
 * 'reviewed' report as removed. Before 8428ebf the keep-content button
 * ("Dismiss Report (Keep Content)", approveReport) wrote 'reviewed' too, so
 * prayers an admin explicitly kept are now hidden as if removed.
 *
 * How a kept report is told apart from a removed one: the admin_actions audit
 * table. Since f1165e4 (2026-04-15) each queue button writes one row with
 * target_type 'report' and target_id = the report id:
 *
 *   button                          report status   audit action (historical)
 *   Dismiss Report (Keep Content)   'reviewed'      'resolve_report'
 *   Remove Content                  'reviewed'      'dismiss_report' (mislabel, fixed
 *                                                    to 'hide_prayer' in pj-s28-15)
 *   Dismiss                         'dismissed'     'dismiss_report'
 *
 * Plain Dismiss never wrote 'reviewed', so on a 'reviewed' report the latest
 * audit row is decisive: 'resolve_report' = kept, 'dismiss_report' or
 * 'hide_prayer' = removed. Kept reports are set to 'dismissed', which is what
 * approveReport writes today.
 *
 * Reports with NO audit row (actioned 2026-04-08..04-15 before audit logging,
 * or where the audit insert failed) are ambiguous. The fallback signal is the
 * content's current state: removal sets the prayer to 'expired' (or nulls an
 * interaction's message), so content still active/answered was probably
 * kept. "Probably", because before 8428ebf an author could renew or answer a
 * removed prayer back to active/answered. These rows are listed separately
 * and are only changed with --include-unaudited, after a human has read them.
 *
 * Usage:
 *   node --env-file=.env.local scripts/backfill-dismissed-reports.mjs                 # dry run
 *   node --env-file=.env.local scripts/backfill-dismissed-reports.mjs --commit        # audited only
 *   node --env-file=.env.local scripts/backfill-dismissed-reports.mjs --commit --include-unaudited
 *
 * Run --commit together with the pj-s28-15 deploy: until it runs, public
 * pages hide prayers that an admin kept.
 */
import { neon } from '@neondatabase/serverless';
import { pathToFileURL } from 'node:url';

const COMMIT = process.argv.includes('--commit');
const INCLUDE_UNAUDITED = process.argv.includes('--include-unaudited');
let sql;

const KEPT_ACTIONS = new Set(['resolve_report']);
const REMOVED_ACTIONS = new Set(['dismiss_report', 'hide_prayer']);

/**
 * Sort 'reviewed' report rows (shape of the query in main) into four groups.
 * Pure, so it is unit tested without a database.
 */
export function classifyReviewed(rows) {
  const keptAudited = [];
  const removedAudited = [];
  const unauditedLikelyKept = [];
  const unauditedLeft = [];

  for (const r of rows) {
    if (r.audit_action && KEPT_ACTIONS.has(r.audit_action)) {
      keptAudited.push(r);
    } else if (r.audit_action && REMOVED_ACTIONS.has(r.audit_action)) {
      removedAudited.push(r);
    } else {
      const contentStillUp = r.prayer_id
        ? r.prayer_status === 'active' || r.prayer_status === 'answered'
        : r.interaction_id
          ? r.interaction_has_message === true
          : false;
      (contentStillUp ? unauditedLikelyKept : unauditedLeft).push(r);
    }
  }

  return { keptAudited, removedAudited, unauditedLikelyKept, unauditedLeft };
}

async function tableExists(name) {
  const rows = await sql`
    select 1 from information_schema.tables
     where table_schema = 'public' and table_name = ${name}`;
  return rows.length > 0;
}

async function reportStatusCounts() {
  return sql`select status::text as status, count(*)::int c from reports group by status order by status`;
}

function countOf(rows, status) {
  return rows.find((r) => r.status === status)?.c ?? 0;
}

function preview(text) {
  return text == null ? '(none)' : String(text).replace(/\s+/g, ' ').slice(0, 40);
}

async function main() {
  sql = neon(process.env.DATABASE_URL);

  for (const table of ['reports', 'admin_actions']) {
    if (!(await tableExists(table))) {
      console.log(`Table "${table}" does not exist in this database. Nothing to backfill; exiting.`);
      return;
    }
  }

  const before = await reportStatusCounts();
  console.log('report status before:');
  for (const r of before) console.log(`  ${r.status}: ${r.c}`);

  // Every 'reviewed' report with the latest queue audit row for it (if any)
  // and the current state of the reported content.
  const reviewed = await sql`
    select r.id,
           to_char(r.created_at, 'YYYY-MM-DD HH24:MI') as reported,
           r.prayer_id,
           r.interaction_id,
           p.status::text as prayer_status,
           left(p.content, 40) as prayer_preview,
           i.message is not null as interaction_has_message,
           a.action::text as audit_action,
           to_char(a.created_at, 'YYYY-MM-DD HH24:MI') as audited
      from reports r
      left join prayers p on p.id = r.prayer_id
      left join prayer_interactions i on i.id = r.interaction_id
      left join lateral (
        select aa.action, aa.created_at
          from admin_actions aa
         where aa.target_type = 'report'
           and aa.target_id = r.id
           and aa.action in ('resolve_report', 'dismiss_report', 'hide_prayer')
         order by aa.created_at desc
         limit 1
      ) a on true
     where r.status = 'reviewed'
     order by r.created_at`;

  const { keptAudited, removedAudited, unauditedLikelyKept, unauditedLeft } = classifyReviewed(reviewed);

  const show = (label, rows) => {
    console.log(`\n${label}: ${rows.length}`);
    for (const r of rows) {
      const target = r.prayer_id
        ? `prayer ${r.prayer_id} [${r.prayer_status ?? 'deleted'}] ${preview(r.prayer_preview)}`
        : r.interaction_id
          ? `interaction ${r.interaction_id} [message ${r.interaction_has_message ? 'present' : 'cleared'}]`
          : 'content deleted';
      console.log(`  report ${r.id}  reported ${r.reported}  audit ${r.audit_action ?? '-'} ${r.audited ?? ''}  ${target}`);
    }
  };

  console.log(`\n${reviewed.length} report(s) with status 'reviewed'.`);
  show("KEPT per audit ('resolve_report') -> will be set to 'dismissed'", keptAudited);
  show('REMOVED per audit -> stay reviewed', removedAudited);
  show(
    `NO AUDIT ROW, content still up -> ${INCLUDE_UNAUDITED ? "will be set to 'dismissed'" : 'left alone (pass --include-unaudited to change)'}`,
    unauditedLikelyKept
  );
  show('NO AUDIT ROW, content removed or gone -> stay reviewed', unauditedLeft);

  const planned = [...keptAudited, ...(INCLUDE_UNAUDITED ? unauditedLikelyKept : [])];
  const plannedIds = planned.map((r) => r.id);
  const untouchedIds = reviewed.map((r) => r.id).filter((id) => !plannedIds.includes(id));

  if (plannedIds.length === 0) {
    console.log("\nNothing to change: no 'reviewed' report qualifies.");
    return;
  }

  if (!COMMIT) {
    console.log(`\nDRY RUN — nothing changed. ${plannedIds.length} report(s) would be set to 'dismissed'. Re-run with --commit.`);
    return;
  }

  const updated = await sql`
    update reports
       set status = 'dismissed'
     where status = 'reviewed'
       and id = any(${plannedIds}::uuid[])
    returning id`;

  console.log(`\nset ${updated.length} report(s) to 'dismissed'`);

  let failed = false;

  if (updated.length !== plannedIds.length) {
    console.error(`\nERROR: expected ${plannedIds.length} update(s), got ${updated.length}. A report changed during the run; investigate.`);
    failed = true;
  }

  const updatedSet = new Set(updated.map((r) => r.id));
  const unexpected = updated.filter((r) => !plannedIds.includes(r.id));
  if (unexpected.length > 0) {
    console.error(`\nERROR: ${unexpected.length} unplanned report(s) changed:`);
    for (const r of unexpected) console.error(`  ${r.id}`);
    failed = true;
  }

  // Every 'reviewed' report that was not planned must still be 'reviewed'.
  if (untouchedIds.length > 0) {
    const still = await sql`
      select id from reports where status = 'reviewed' and id = any(${untouchedIds}::uuid[])`;
    const stillSet = new Set(still.map((r) => r.id));
    const changed = untouchedIds.filter((id) => !stillSet.has(id) && !updatedSet.has(id));
    if (changed.length > 0) {
      console.error(`\nERROR: ${changed.length} report(s) that should stay 'reviewed' no longer are:`);
      for (const id of changed) console.error(`  ${id}`);
      failed = true;
    }
  }

  const after = await reportStatusCounts();
  console.log('report status after:');
  for (const r of after) console.log(`  ${r.status}: ${r.c}`);

  // Totals: 'reviewed' drops by exactly the number updated, 'dismissed' grows
  // by it, unless reports were actioned concurrently (then re-run the dry run).
  const reviewedDelta = countOf(before, 'reviewed') - countOf(after, 'reviewed');
  const dismissedDelta = countOf(after, 'dismissed') - countOf(before, 'dismissed');
  if (reviewedDelta !== updated.length || dismissedDelta !== updated.length) {
    console.error(
      `\nERROR: counts moved unexpectedly (reviewed -${reviewedDelta}, dismissed +${dismissedDelta}, updated ${updated.length}). ` +
        'Another admin may have actioned reports during the run; re-run the dry run and compare.'
    );
    failed = true;
  }

  if (failed) process.exit(1);

  console.log("\nOK — kept reports are now 'dismissed'; removed and unaudited-removed reports untouched.");
}

// Run only when executed directly, so the unit test can import classifyReviewed.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error('ERR', e.message);
    process.exit(1);
  });
}
