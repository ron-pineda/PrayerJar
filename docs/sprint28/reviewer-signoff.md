# Sprint 28 Reviewer Sign-off

Reviewed: 2026-12-03. Range: `96005e4..HEAD`, 14 commits on `feature/prayer-jar`, not yet pushed.
Mode: read-only. No edits to src, no commits, no database access. `.agent-state/` is untouched because this task's brief overrides Reviewer.md's tasks.json step. PM updates the board from this report.

**Overall: NOT READY TO PUSH.** Two read paths still leak anonymous, group and removed content (R1, R2), and the privacy page says something -13 has just made false (R3). Each fix is small. Everything else is either approved or an owner decision.

## Gates (re-run by Reviewer)

| Gate | Result |
|---|---|
| `tsc --noEmit` | exit 0 |
| `vitest run` | 74 files, 584 tests passed. Unit tests only: `vitest.config.ts` excludes `*.integration.test.*` unless `VITEST_MODE=integration`, so nothing touched prod. |
| `eslint src --quiet` | 130 errors in total. I compared every changed `src` file before and after (stdin vs HEAD): **0 new**. `terms/page.tsx` went from 1 error to 0. The rest predate this sprint. |
| `next build` | exit 0, 106 static pages. Prerender reads prod through `.env.local`, read-only. |
| Migrations | No files under `src/db/` changed in this range, so `deploy.yml`'s `db:migrate:deploy` has nothing new to apply. |
| `npm audit --omit=dev` | 0 critical. 1 high (`tar`, through `@capacitor/cli` tooling) and 5 moderate. |

## Per-task verdicts

| Task | Verdict | Evidence / notes |
|---|---|---|
| pj-s28-01 security deps (c7f31e0) | **done** | No critical advisories left. `next` is 16.5.0, `next-auth` beta.32. `tar` is still high, but only in build tooling. |
| pj-s28-06 dep trim (45397ce) | **done** | Nothing imports `nodemailer` or `@vercel/og` (auth uses the Resend provider, `src/lib/auth.ts:3`). `opengraph-image.tsx` now uses `next/og`. Sentry moved to `@sentry/nextjs/config`, and the build passes. The lockfile no longer has `sharp`/`@img/sharp-linux-x64`, because Next 16.5 ships `@next/safe-image-optimization-*`. QA should run a Linux build (Q9). |
| pj-s28-07 status-only wall (b980265) | **done** | No `expiresAt` filter is left on any read path (grep). The renew UI is gone from `prayer-card.tsx`. |
| pj-s28-08 privacy/terms (cc4d44b) | **needs-rework** | See R3. `privacy/page.tsx:58-59` says "To delete your account, contact us", but self-serve deletion exists (`settings/page.tsx:264` → `DELETE /api/v1/account/delete`), and -13 makes it work in this same release. Also: `:49` "removes it from our database for good" is true of the DB only. Uploaded image/audio/video blobs are never `del()`'d and stay reachable at their public URLs. Fix the wording or delete the blobs. |
| pj-s28-09 hide-past-due script (eeb103a, cd16cac) | **done** | The SQL-side compare is right. The UPDATE is one atomic statement guarded by `status='active'`, so re-runs are idempotent. Notes: `exit(1)` at `:130` fires after the UPDATE has already committed (runbook item). The header at `:23` says "Authors can still renew a hidden prayer from /my-prayers", which is stale because that UI was removed in -07. |
| pj-s28-10 moderation renew/answer guard (8428ebf) | **done** | I rendered the SQL. `update "prayers" ... where (... and not exists (select 1 from "reports" where "reports"."prayer_id" = "prayers"."id" and "reports"."status" = 'reviewed'))` is valid and correlates to the update target. |
| pj-s28-11 email links (df80155) | **done** | The church digest now uses the slug. Unsubscribe and manage links point to `/settings`, which exists. Follow-up, not a blocker: "Unsubscribe" lands on a sign-in-gated page, and some of those emails (welcome drips, badge) may have no matching toggle there. |
| pj-s28-12 prayer delete FK cleanup (96a2e39) | **done** | `prayerDeletionCleanup` (`prayer.service.ts:221`) covers all four NO ACTION refs (notifications ×2, reports ×2). Every statement is scoped by the owned subquery, so a non-owner changes 0 rows. One pre-existing bare delete is left: `church-platform.service.ts:241` `deleteChurchPrayerAsAdmin`. In practice no prayer has `church_id` set, so it is low priority. |
| pj-s28-13 account deletion (5b5ed11) | **done, with owner decisions D1–D5 before push** | The statement order is correct against the FKs in schema.ts and the migrations (rendered SQL below). Every NO ACTION ref into users and every SET NULL-on-NOT NULL ref is covered. D5 (Stripe) can block if any subscriptions are active. |
| pj-s28-14 group prayer 404 (b2a46ee) | **done for the surfaces it fixed. The gap is in R1/R2.** | `getPublicPrayerById` (`prayer.service.ts:129`) is used by `/p/[id]`, its metadata, both OG routes and `GET /api/v1/prayers/[id]`. The testimony **API** and the morning email are still open; they are fixed under -17. |
| pj-s28-15 removed content hidden + labels (82b336f) | **done** | The wall, praise wall, `getTestimonyById`, search and the v2 API all apply `notRemovedByModeration`. The audit label is now `hide_prayer`, and the enum value exists since `0025_oval_quasar.sql:1`. |
| pj-s28-16 reports backfill (21cc590) | **done** | The audit-label mapping matches the pre-sprint code (`resolve_report` = kept, `dismiss_report` = removed or dismissed, since f1165e4). The UPDATE is guarded with `status='reviewed' and id = any(...)`, so it is idempotent. `exit(1)` at `:231` also fires after the commit. Unaudited rows are left alone by default, which hides any kept prayer from 04-08..04-15 until a human passes `--include-unaudited`. |
| pj-s28-17 public JSON whitelist + anonymity (22aaf8c) | **needs-rework** | See R1 and R2. The whitelist (`src/lib/public-prayer.ts`) is good. But `GET /api/v1/prayers/[id]/testimony` was missed, and the morning email sends group and removed prayers to every opted-in user. |

## Required rework (blocking)

**R1 (HIGH, pj-s28-17, also covers the -14 and -15 gap): `src/app/api/v1/prayers/[id]/testimony/route.ts:55-102` (GET, no auth).**
- It filters only on `id` and `isNotNull(answeredAt)`. There is no `status='answered'`, no `isNull(groupId)` and no `notRemovedByModeration`.
- It looks up the author and returns their first name with no `isAnonymous` check (`:78-90`).

So any anonymous, group-only, or moderation-removed answered prayer still returns its content plus the author's first name. This is the same leak -17 closed in `getTestimonyById`, and it makes the privacy line "Anonymous requests do not display your name" false. Fix: route the GET through `getTestimonyById`, or give it the same filters and anonymity rule.

**R2 (HIGH, pj-s28-17/-14): `src/app/api/cron/morning-email/route.ts:98-106`.**
- The "pray for these" picker selects `status='active' and author_id <> user`, with no `isNull(groupId)` and no `notRemovedByModeration`.
- Members-only group prayers, and removed content that an author renewed back to active before -10, are emailed to strangers every morning.
- Side bug: `ne(author_id, user)` drops NULL-author prayers.

Fix: use the same wall predicate as `getRandomPrayer`.

**R3 (MEDIUM, pj-s28-08): `privacy/page.tsx`.**
- `:58-59` must say that you can delete your account in Settings.
- `:49` "for good": either delete the blobs on prayer and account delete, or say that attached photos and audio/video files are deleted from the database but not from file storage. I recommend doing the deletion.

## Owner decisions for pj-s28-13 (not code bugs; the PM should put them to the owner)

Account deletion removes some data that belongs to **other** people. The dialog says "your" data.

- **D1.** Former members' prayers left in a group with no other members are **deleted** (`account.service.ts:51-55`). The alternative, letting them go public via SET NULL, is worse, so this is defensible. It still needs to be a conscious choice.
- **D2.** Events the user created are deleted along with **every congregant's `event_prayers`** (`:100`), even when the church is handed to another admin.
- **D3.** `prayer_assignments` the user made to other people are deleted (`:98`). So are their pastoral notes (`:96`). Also `church_legal_acceptances` (`:103`): deleting a church's signed-terms acceptance record is a **Legal** question.
- **D4.** A church with no other admin or pastor is cascade-deleted with all its members' church data (comment above `:133`).
- **D5 (possible blocker).** Nothing cancels Stripe. `subscriptions` and `stripe_customers` cascade away and Stripe keeps billing. A handed-over church also loses its `subscription_id` (SET NULL). If QA finds **any** active subscription on the branch, this blocks.

## Non-blocking findings (file as follow-ups)

- Privacy understatements that predate -08 but contradict `/legal/subprocessors/data.ts`:
  - `:27` says data is shared only with Resend. In fact prayer text goes to Vercel AI Gateway and Anthropic, and Sentry, Stripe, Google sign-in and Vercel Blob are also used.
  - Location is not mentioned. `pray-for-button.tsx:28-33` collects jittered geolocation, `prayer_interactions` stores it, and `/api/v1/sse/prayer-map` streams it publicly, including for group prayers.
  - Recommend that Legal adjusts this text in the same release as R3.
- `:53` "Each prayer request also has its own share page" overstates: group, removed and hidden prayers 404.
- Some counts skip the group and moderation filters: homepage `(public)/page.tsx:54`, `/pray` count, and `praise-wall/page.tsx:24-26`. They show counts only, never content.
- `/api/v1/collections/[slug]` has no status or moderation filter. Collections are admin-curated.
- There is no admin path to restore a prayer once it is removed (`'reviewed'` is permanent).

## Rendered SQL for account deletion (offline `toSQL`, no DB)

There are 23 statements in one `db.batch`, which neon-http sends as one non-interactive transaction. QA should confirm on real Postgres that each one runs without error:
- 0–3: notifications, reports ×2, then `delete from "prayers" where "prayers"."id" in (select "prayers"."id" from "prayers" where author_id=$1 or group_id in (dead groups))`. The DELETE reads its own table through a subquery, which is valid.
- 18: `update "group_members" set "role"=$1 where "group_members"."id" in (select distinct on ("group_members"."group_id") "group_members"."id" ... order by group_id, joined_at, id)`. DISTINCT ON inside IN is valid, and the inner `group_members` shadows the outer one.
- 19 and 20: correlated subqueries in `SET created_by = (select ... where ..."group_id" = "groups"."id" ... limit 1)` and `"church_members"."role" in ('admin','pastor')`, which compares an enum to unknown literals.
- 22: `delete from "users" ... returning "id"`, which then cascades.

## Ranked QA checklist (Neon branch copy of prod)

Point the scripts at the **branch**. Their usage lines use `--env-file=.env.local`, which is PROD. Use a separate env file and print/confirm the host before any `--commit`.

1. **R1/R2 regression, after the fix.** Answered anonymous, group and removed prayers must 404 on the testimony API and never show a name. Seed a group prayer and confirm the morning-email query cannot pick it.
2. **FK audit on the branch.** Query `pg_constraint` for every FK into `users`, `prayers`, `prayer_interactions`, `groups`, `churches`, `events` and `event_licenses`, with `confdeltype` and the column's `attnotnull`. Diff the result against the three groups in `account.service.ts`. The coverage test reads schema.ts, not prod, and prod is known to drift.
3. **Account deletion, end to end,** for these users:
   - (a) a plain user with prayers, interactions on others' prayers, reports filed, and notifications;
   - (b) the creator of a group that has other members (expect handover, and the earliest member becomes owner);
   - (c) the creator of a solo group;
   - (d) a church creator with another admin, and one with a pastor only;
   - (e) a user who moderated event prayers, reviewed flags, or has `church_legal_acceptances`.

   Also force a failure (for example a temporary NOT NULL violation) and confirm **nothing** was deleted, to prove the batch is atomic.
4. **Prayer delete** of a prayer that has others' interactions, notifications on it and its interactions, and reports on both. Confirm the reports survive with null links, and that a non-owner call changes 0 rows.
5. **Moderation guards.** For a prayer with a `'reviewed'` report, renew and answer return null/error, and every public surface hides it. For a prayer with only a `'dismissed'` report, it shows.
6. **`-09` script.** Run `show timezone` first; it must be UTC/GMT, because `expires_at` is `timestamp` without time zone and the script casts it to `timestamptz`. Then dry-run, `--commit`, and re-run (expect 0). Confirm the answered count is unchanged.
7. **`-16` backfill.** Run it against the branch. Verify `admin_action_type` contains `hide_prayer` and `resolve_report`, because the query's `in (...)` literal errors on a missing enum value. Check that each "kept" row maps to a `resolve_report` audit row. Show the owner the unaudited list.
8. **`db:migrate:dry-run`** on the branch: expect nothing pending.
9. **Clean Linux `npm ci && next build`.** The lockfile was regenerated on Windows and the sharp entries are gone. Smoke-test `next/image` and OG images on a preview.
10. Confirm `PRAYER_EXPIRY_ENABLED` is **unset** in Vercel production. If it is set, the cron contradicts the new terms.

## Release-sequence corrections

1. **Owner confirmation.** Every prayer that is active today was posted under the old "expires after 30 days" promise, which the privacy page said until this commit. -09 hides only those already past day 30 when it runs. Prayers still inside their 30 days will stay up indefinitely. This matches the stated decision, but the owner should confirm it explicitly.
2. **-09: run `--commit` immediately before the push, and again right after the deploy goes live.** Prayers that cross day 30 during the CI build and deploy window would otherwise reappear. Old code hides them via `expiresAt`; new code does not. The script is idempotent. If the deploy fails after -09 has run, nothing goes wrong, because old code hides the same rows.
3. **-16: dry-run before the push, `--commit` right after the deploy.** It is also harmless to `--commit` before the push, since old code never reads report status. But a "keep" pressed between the run and the go-live writes `'reviewed'` again, so always re-run after the deploy, or freeze the admin queue during the release.
4. **Both scripts: `exit(1)` after `--commit` means the single UPDATE is already committed, not rolled back.** It signals that a post-check disagreed, for example because an author answered a prayer mid-run. Re-running is safe. The runbook must say this.
5. No migrations ship in this release, so `db:migrate:deploy` is a no-op. Confirm with item 8.
