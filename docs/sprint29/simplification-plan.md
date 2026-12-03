# Sprint 29: Simplification Plan (pj-s28-04-feature-inventory)

**Author:** Architect. **Date:** 2026-12-03. **Status:** Plan only. No code was changed.
**Inputs:** Ron's KEEP / FREEZE / DELETE decision (restart brief). Next **16.5.0** docs read at `node_modules/next/dist/docs/app/api-reference/file-conventions/proxy.md`.
**Hard rules for every package below:**
- Do not edit `src/db/schema.ts` or `src/db/migrations/**`, and run no drizzle-kit generate/push. Tables stay; see §1.9.
- Do not touch `package.json` or the lockfile. Security owns them this sprint, and dependency pruning comes later (§4.4).
- Do not edit `src/lib/analytics-redact.ts` or `src/lib/subdomain-reserved.ts`. Their segment and word lists are defensive and harmless, and editing them only churns tests.
- Do not remove any `isNull(prayers.groupId)` or `isNull(prayers.churchId)` filter in `prayer.service.ts` or `homepage.service.ts` (lines 71, 194, 218, 251 and the homepage equivalent). Those filters are what keeps group and church prayers off the public feeds after the UIs are gone.
- Keep `export.service.ts` exporting `checkIns` and `griefDates`. The rows still exist and the export is a privacy obligation. `account/delete` relies on FK cascades, so do not touch it.

---

## 0. Baseline (measured, not estimated)

| Metric | Measured | Task brief said |
|---|---|---|
| Pages (`page.tsx`) | **80** | ~75 |
| API routes | **96** (92 `route.ts` + 4 `route.tsx` OG) | ~110 |
| Crons in `vercel.json` | **13** (`expire-prayers` route exists but is intentionally unscheduled) | 13 |
| TS/TSX lines in `src/` | **~50.9k** | ~40k |
| Vitest cases | **~517** (regex count of `it(`/`test(`, which misses `it.each`) across 68 test files | — |

---

## 1. DELETE: file-level inventory

Legend: **rm** = delete the file or dir. **edit** = remove the reference only.

### 1.1 Prayer partners (+ partner-matching cron + partner-messages)
- rm `src/app/(dashboard)/partner/` (page)
- rm `src/app/api/v1/partners/end/route.ts`, `src/app/api/v1/partners/extend/route.ts`, `src/app/api/v1/partner-messages/route.ts`
- rm `src/app/api/cron/partner-matching/route.ts`
- rm `src/services/partner.service.ts`
- rm `src/components/partner/` (`end-partnership-button`, `extend-banner`, `message-thread`)
- edit `src/lib/analytics.ts`: delete `trackPartnerMatch()` (no callers)
- edit `src/components/user-menu.tsx:46`: remove the `/partner` item
- edit `vercel.json`: remove `/api/cron/partner-matching`
- `ai.service` is also imported by partner-messages. It stays because core uses it.

### 1.2 Adoptions / adopted
- rm `src/app/(dashboard)/adopted/` (page), `src/app/api/v1/adoptions/route.ts`, `src/services/adoption.service.ts`, `src/components/adopt-prayer-button.tsx`
- edit `src/app/(public)/p/[id]/page.tsx`: remove the imports on lines 14 and 16, `getAdoptionCount`/`isAdopted` from the `Promise.all` at lines 56-59, and `<AdoptPrayerButton>` at ~137
- edit `src/components/prayer-card.tsx`: remove the line 18 import, the `isAdopted`/`adoptionCount` props (49, 55), `handleAdopt` (99-115) and `<AdoptPrayerButton>` (~244-262). Then grep the callers of `PrayerCard` for `isAdopted=`/`adoptionCount=` props and drop them.
- edit `src/components/user-menu.tsx:43`: remove `/adopted`

### 1.3 Prayer chains
- rm `src/app/api/v1/chains/route.ts`, `chains/[id]/join/route.ts`, `chains/[id]/participants/route.ts`
- rm `src/services/chain.service.ts`, `src/components/prayer-chain.tsx`
- edit `p/[id]/page.tsx`: remove the imports on lines 15 and 17, `getChainByPrayer` from the `Promise.all`, and `<PrayerChain>` at ~146

### 1.4 Check-ins
- rm `src/app/api/v1/check-ins/route.ts`, `src/services/care.service.ts` (only importer is check-ins), `src/components/check-in-pulse.tsx`
- edit `p/[id]/page.tsx`: remove the line 13 import and `<CheckInPulse>` at ~144
- Keep `checkIns` in `export.service.ts`.

### 1.5 Grief anniversaries (+ grief-dates + cron)
- rm `src/app/api/cron/grief-anniversaries/route.ts`, `src/app/api/v1/grief-dates/route.ts`, `src/emails/grief-anniversary.tsx`
- edit `src/components/prayer-form.tsx`: remove the `griefLabel`/`griefDate` state (41-42), the POST to `/api/v1/grief-dates` (59-76), the reset (~82) and the grief-date input JSX. **Keep `'grief'` as a prayer category (line 21).**
- edit `vercel.json`: remove `/api/cron/grief-anniversaries`
- Keep `griefDates` in `export.service.ts`. Keep the `export.service.test.ts` grief assertions.

### 1.6 Intercessor-care cron
- rm `src/app/api/cron/intercessor-care/route.ts`, `src/emails/intercessor-thanks.tsx`
- edit `src/services/email.service.ts`: delete `sendIntercessorCareEmail` (line 167) and its template import
- edit `vercel.json`: remove `/api/cron/intercessor-care`
- Note: `badge.service.ts` and `ai.service.ts` mention "intercessor" as a badge name or copy. That is not this feature, so leave it.

### 1.7 Wrapped / world-prayer / map + SSE prayer-map / praying-now
- rm `src/app/(public)/wrapped/`, `src/app/api/og/wrapped/`, `src/services/wrapped.service.ts` (+ `.test.ts`)
- rm `src/app/(public)/world-prayer/`
- rm `src/app/(public)/map/`, `src/components/map/` (+ `prayer-map.test.tsx`), `src/app/api/v1/sse/prayer-map/` (+ `route.test.ts`)
- rm `src/app/api/v1/praying-now/route.ts`, `src/components/praying-now-counter.tsx` (already has zero importers)
- edit `src/lib/feature-flags.ts`: delete the `PRAYER_MAP`, `WRAPPED`, `WORLD_PRAYER` and `CAMPAIGNS` keys (no production readers). Edit `feature-flags.test.ts:120-123` to match.
- Leave the `subdomain-reserved.ts` words and the analytics-redact `wrapped` segment alone.

### 1.8 Extra public pages
| Page dir (rm) | Inbound refs to edit |
|---|---|
| `(public)/press/` | `sitemap.ts`. Also check `public/press/` (empty dir) |
| `(public)/partners/` (refs `/api/v2`, `/church/create`) | `sitemap.ts` |
| `(public)/trust/` | `sitemap.ts`. **`public/sw.js:2` SHELL includes `/trust`**, see risk R1 |
| `(public)/legal/dpa/` (incl. `actions.ts`, `actions.test.ts`, `constants.ts`, `DpaAcceptButton.tsx`) | `docs/churches/connect-planning-center` (deleted with docs) |
| `(public)/legal/subprocessors/` (incl. `data.ts`, `subprocessors.test.ts`) | `src/app/layout.tsx:128` footer link |
| `(public)/campaigns/[slug]/` | `sitemap.ts` (comment only) |
| `(public)/browse/collections/[slug]/` | `browse/page.tsx:12,34-42,62-80` (Collections section) |
| `(public)/give/` | `layout.tsx:130` footer; `sitemap.ts`; `components/donation-prompt.tsx` (rm, zero importers); `(dashboard)/billing/page.tsx` (§3) |
| `(public)/docs/` (5 pages: index, features, guide, churches, churches/connect-planning-center) | `layout.tsx:124` footer; `sitemap.ts` (4 entries); `next.config.ts` redirect `/docs/paid → /docs/churches`; `(church)/.../settings/integrations/ChmsConnectCard.tsx` (frozen; edit its `/docs/...` href to a no-op, or leave it, since it is unreachable) |
| `(public)/help/` | `layout.tsx:125` footer; `sitemap.ts` |

Collections:
- rm `src/app/api/v1/collections/route.ts`, `collections/[slug]/route.ts`, `api/v1/admin/collections/route.ts`, `admin/collections/[id]/prayers/route.ts`
- edit `src/services/collections.service.ts`: delete `getPublishedCollections`. **Keep `getCategoryCounts`**, which `/browse` uses. Either leave it in the file or move it to `prayer.service.ts` (preferred) and delete the file.

### 1.9 Developer / media surface
- rm `src/app/api/v1/api-keys/route.ts`, `api-keys/[id]/route.ts`, `src/services/api-key.service.ts` (+ `.test.ts`), `src/lib/api-key-auth.ts`
- rm `src/app/api/v2/prayers/route.ts`, `src/app/api/v2/stats/route.ts`
- rm `src/app/api/upload/audio/route.ts`, `src/components/audio-recorder.tsx` (+ `.test.tsx`)
  - edit `prayer-form.tsx`: remove the line 13 import, `audioUrl` state (38, 53, 80) and `<AudioRecorder>` (164-168)
  - **keep** `prayer-card.tsx:179-180` `<audio>` playback so existing audio prayers still render
- rm `src/app/api/upload/video/route.ts`, `src/components/video-recorder.tsx` (+ `.test.tsx`)
  - edit `prayer-testimony-dialog.tsx`: remove the line 14 import, the `videoUrl`/`videoDurationSeconds` state (36-37, 45-46, 89-94) and `<VideoRecorder>` (86+). Pass `videoUrl: null` in `onConfirm`, or drop the fields.
  - edit `prayer-card.tsx:302-305`: the video `fd.set` becomes dead, so remove it. Keep video playback if it renders anywhere. Grep `videoUrl` in the praise-card and testimony pages and leave the render sites in place.
- **Keep** `src/app/api/upload/route.ts` (photo upload), which `photo-upload.tsx` uses from `prayer-form` and the testimony dialog.

### 1.10 Navigation, SEO and config edits (all owned by WP-0, see §4)
- `src/app/layout.tsx` footer (lines 122-130): remove `/for-churches` (freeze), `/docs`, `/help`, `/legal/subprocessors` and `/give`. Keep About, Privacy, Terms and Contact.
- `src/components/user-menu.tsx`: remove `/adopted` and `/partner` (plus `/groups` if Ron agrees, §3). The church links disappear on their own once the layout passes `myChurch={null}` (§2).
- `src/app/sitemap.ts`: remove `/for-churches`, `/give`, `/help`, `/world-prayer`, `/map`, `/partners`, `/press`, `/trust`, `/docs`, `/docs/features`, `/docs/guide` and `/docs/churches`. **Kept:** `/`, `/pray`, `/browse`, `/praise-wall`, `/find-a-church`, `/know-jesus`, `/about`, `/contact`, `/privacy`, `/terms` and `/pray/[category]`.
- `src/app/robots.ts`: no change. It already disallows `/api/`, `/admin/` and `/church/`.
- `src/proxy.ts` `PROTECTED_PREFIXES`: keep as is. Remove `/journal`/`/badges` only if Ron deletes them (§3).
- `next.config.ts` `redirects()`: replace both existing entries and add 308s for every URL that was in the sitemap or indexed:

  ```
  /docs, /docs/:path*          -> /about
  /help                        -> /contact
  /give                        -> /about
  /press, /partners            -> /about
  /trust, /legal/:path*        -> /privacy
  /world-prayer, /map          -> /pray
  /campaigns/:slug             -> /pray
  /wrapped/:year               -> /my-prayers
  /browse/collections/:slug    -> /browse
  /adopted, /partner           -> /my-prayers
  ```
  - Delete `/for-churches/demo -> /for-churches`. Its target is frozen, and next.config redirects run *before* proxy (proxy.md, "execution order").
  - **Do not add redirects for frozen paths.** They would fire even when the switch is on.
- `public/sw.js`: remove `/trust` from `SHELL` and bump the `CACHE` name (R1).

### 1.11 Tables that become unused (leave in place, decide later)
`prayer_partnerships`, `partner_messages`, `prayer_adoptions`, `prayer_chains`, `chain_participants`, `check_ins`, `grief_dates`, `campaigns`, `collections`, `collectionPrayers`, `api_keys`, `donations`, `stripe_customers`, `plans`, `subscriptions`, `push_subscriptions` (if push is deleted), `groups`/`group_members` (if groups are deleted; **`prayers.group_id` must stay**), and `prayers.audio_url` (written no more, still read).
- Enum values to keep: `notification_type` values `partnership_request`, `partnership_ended`, `chain_joined` and `group_joined`. Old rows still render, and `notification-item.tsx` only links `/p/[id]`.
- Later decision path: export a snapshot, then one-off `scripts/apply-NNNN-runner.mjs`. Prod Neon drifts from SQL migrations, so drizzle-kit drops are unsafe.

---

## 2. FREEZE: single switch

### 2.1 Mechanism (recommended)
**One env var, `CHURCH_PLATFORM_ENABLED`.** Unset or anything other than `"true"` means frozen. Do not set it in Vercel.
- Read it through one helper, `src/lib/church-platform-switch.ts` (new). It exports:
  - `isChurchPlatformEnabled()`
  - `FROZEN_PAGE_PREFIXES`
  - `FROZEN_API_PREFIXES`
  - `isFrozenPath(pathname)`
- Enforce it in exactly two layers:

1. **`src/proxy.ts` (the route gate).** Next 16 renamed middleware to proxy. It defaults to the Node runtime, and the file must export a single default or `proxy` function plus a static `config.matcher`.
   - Add `if (!isChurchPlatformEnabled() && isFrozenPath(pathname)) …` as the **first step of `route()`, before the subdomain block.** In that position, turning on `SUBDOMAIN_ROUTING` later cannot un-freeze anything.
   - Pages: `NextResponse.rewrite(new URL('/__frozen', req.url))`. That path does not exist, so the branded `not-found.tsx` renders. QA must confirm the status is 404. If it is not, fall back to `new NextResponse(null,{status:404})`, which is the same pattern as the admin gate.
   - APIs: `NextResponse.json({error:'Not found'},{status:404})`.
   - Subdomain block: when frozen, redirect any `*.prayerjar.org` host to the apex `/` without the DB lookup.
   - **Matcher:** the current matcher excludes all of `/api`. Do not widen it to all of `/api`, because `auth()` would then wrap NextAuth's own routes. **Append explicit constant entries.** Matcher values must be static literals (proxy.md, "matcher values need to be constants"):
     ```
     '/api/v1/church', '/api/v1/church/:path*', '/api/v1/events/:path*', '/api/v1/embed/:path*',
     '/api/v1/sse/event/:path*', '/api/v1/checkout', '/api/v1/churches/:placeId/claim/:path*',
     '/api/auth/chms/:path*', '/api/webhooks/chms/:path*', '/api/webhooks/stripe',
     '/api/cron/chms-sync-runner', '/api/cron/chms-full-sync-scheduler', '/api/cron/chms-summary-scheduler',
     '/api/cron/church-digest', '/api/cron/audit-cleanup'
     ```
     The matcher only decides whether proxy *runs*. `isFrozenPath` decides whether to block. Over-matching costs one `auth()` call and nothing more.
   - **Prefix trap:** `isFrozenPath` must test `/api/v1/church/` (trailing slash) or exactly `/api/v1/church`. A bare `startsWith('/api/v1/church')` would also block `/api/v1/churches/*` (find-a-church, KEEP). The same applies to pages: `/church/` (slash) and exactly `/for-churches`.
   - **Server actions:** proxy.md says "Server Functions … are handled as POST requests to the route where they are used". The importer map shows that `chms.actions.ts` is used only by `(church)/.../ChmsConnectCard.tsx` and `church-join.actions.ts` only by `(public)/church/join/JoinButton.tsx`. `billing.actions.ts`, nonprofit `actions.ts` and `admin/legal-verifications/actions.ts` likewise sit only on frozen routes or have no importers. Gating those page paths therefore covers their actions. For defence in depth, add a one-line `if (!isChurchPlatformEnabled()) notFound()` at the top of each exported action in `chms.actions.ts` and `church-join.actions.ts` (cheap, optional).

2. **Entry-point UI (no links into frozen surfaces).** Server components read the same helper:
   - `src/app/layout.tsx:47-53`: when frozen, skip `getChurchForUser()`. `myChurch = null`, so the church items in `user-menu.tsx:61-65` never render, and one DB call per request is saved.
   - `src/services/homepage.service.ts:108` `getUserChurch` returns `null` when frozen. The homepage tile (`(public)/page.tsx:271-281`) then falls back to `/find-a-church`.
   - `src/app/(public)/find-a-church/[placeId]/page.tsx`: when frozen, do not call `getPlatformChurchForPlace`, and hide the "On PrayerJar" block (112-132) and the Claim banner (165-186). Recommend, save, directions and website stay.
   - `src/app/admin/layout.tsx:39-44`: hide the `legal-verifications` and `chms-sync` nav entries.
   - `src/app/api/cron/welcome-drip/route.ts`: wrap the church-admin drip branch (`sendChurchWelcome2/3`, which links to `/church/${slug}/dashboard`) in the switch. The user drip still runs. Update `welcome-drip/route.test.ts`: the 4 church cases run with the env set to `true`, and add 1 case asserting no church sends when frozen.

**Rejected alternatives:**
- Renaming `(church)` to `_church` (a private folder). It does not cover the scattered public pages or API routes, and unfreezing means a large `git mv`.
- A `feature_flags` DB row. That adds a DB read per proxied request.
- A layout-level `notFound()`. It does not cover route handlers.

**Result:** every frozen page and route still compiles (`next build` type-checks them), and their ~223 vitest cases still run. Vitest calls handlers directly and never goes through proxy.

### 2.2 Frozen surface (`FROZEN_PAGE_PREFIXES` / `FROZEN_API_PREFIXES`)
- **Pages (28):**
  - `/church/` (covers all 22 pages in `src/app/(church)/**`, including `/church/create`, plus `(public)/church/[slug]` and `(public)/church/join`)
  - `/for-churches`
  - `/embed/` (`(public)/embed/[churchSlug]/widget`)
  - `/admin/chms-sync`
  - `/admin/legal-verifications`
- **API (29):**
  - `/api/v1/church` and `/api/v1/church/` (13 routes)
  - `/api/v1/events/` (3)
  - `/api/v1/embed/` (1)
  - `/api/v1/sse/event/` (1)
  - `/api/v1/checkout` (1)
  - `/api/v1/churches/*/claim` (2: claim, claim/verify)
  - `/api/auth/chms/` (2)
  - `/api/webhooks/chms/` (1), `/api/webhooks/stripe` (1)
  - crons: `chms-sync-runner`, `chms-full-sync-scheduler`, `chms-summary-scheduler`, `church-digest`, `audit-cleanup` (5)
- **Services that stay unreferenced from live code:** `church-platform.service`, `event.service`, `pastoral.service`, `billing.service`, `lib/plans.ts`, `lib/chms/**`, `lib/audit.ts` (imported only by the stripe webhook and church-platform, so `audit-cleanup` is church-only), and `church-analytics.service` (zero importers today). The same applies to the emails `church-welcome-1/2/3`, `church-digest` and `church-claim-verify`.
- `church.service.ts` stays live (find-a-church). It imports `getChurchByAdminUserId` from church-platform. That is fine, because the code compiles and is only called on claim paths, which are now frozen.

### 2.3 `vercel.json` after both DELETE and FREEZE (13 → 5)
- **Remove (delete):** `partner-matching`, `grief-anniversaries`, `intercessor-care`
- **Remove (freeze):** `church-digest`, `chms-sync-runner`, `chms-full-sync-scheduler`, `chms-summary-scheduler`, `audit-cleanup`
- **Keep:**
  - `cleanup-church-cache`: serves `church_search_cache`, which find-a-church uses. Keep it despite the name.
  - `purge-moderation-snippets`: privacy.
  - `welcome-drip`: user branch only.
  - `morning-email` and `prayer-followups`: see §3.
- Freeze is not complete until **both** changes are in: the cron entries are out of `vercel.json` **and** the routes are in the proxy matcher.

### 2.4 Find-a-church vs claim/join
- **Search, detail, save, recommend and saved-churches stay live:** `/api/v1/churches/search|geocode|saved|[placeId]|[placeId]/save|[placeId]/recommend`.
- **Claim is frozen:**
  - the UI is hidden on `[placeId]` (above)
  - `/api/v1/churches/[placeId]/claim(/verify)` returns 404 through proxy
  - claim emails already sent link to `claim/verify`, so they will 404. That is acceptable.
- **Join is frozen:** `/church/join` is reached only from `(church)` team pages and `(public)/church/[slug]`, both frozen. No live link remains once the `[placeId]` "Visit Page" block is hidden.

---

## 3. AMBIGUOUS: one line each (all **needs Ron**)

| Item | Rec | Reason |
|---|---|---|
| User prayer groups (`/groups`, `/groups/new`, `/groups/[id]`, 5 `api/v1/groups/*`, `components/group/*`, `group.service.ts`; ~1.5k lines) | **delete** | Social extra outside the core loop. It duplicates the church groups that are being frozen. **First move `components/group/copy-button.tsx` to `components/copy-button.tsx`**, because `testimony/[id]` imports it. Keep the `prayers.groupId` filters. |
| `/journal` | **delete** | No inbound links once `/docs` is gone. It overlaps `/prayed-for` (both list your interactions). Also remove it from `PROTECTED_PREFIXES`. |
| Badges (`/badges`, `api/v1/badges`, `badge.service`, `badge-display`, `badge-earned` email) | **keep** | Wired into core `interaction.service.ts:7,63` and the profile page. Removing them means editing the core loop to save ~250 lines. |
| Push notifications + Capacitor shell (`api/v1/push/subscribe`, `push.service`, `lib/push.ts`, `push-subscribe-button`, `lib/capacitor.ts`(+test), `capacitor.config.ts`) | **delete** | Already dead code. `sendToUser` has no callers, the button has no importers, `capacitor.ts` is imported only by its own test, and no `android/` or `ios/` dirs exist. Package removal waits for Security. |
| `morning-email` cron | **keep** | A daily verse plus prayer nudge drives the "others pray" step. Fix its broken `/settings/notifications` link (R4). |
| `welcome-drip` cron | **keep (user branch)** | Onboarding. The church branch is switched off by the freeze. |
| `prayer-followups` cron | **keep** | Asks the author whether the prayer was answered, which feeds the praise wall (core loop). |
| `ai.service` | **keep** | Core: `moderateContent`, `categorizePrayer`, `moderateImage` and guided prayer (`ai.actions` used by `/pray/[category]`). |
| `/billing` page (now "Giving history") | **delete** | Shows `/give` donations only. `/give` is deleted, nothing links to it, and Stripe is frozen. |
| `/partner` dashboard page | **delete** | It *is* the prayer-partners UI (`getActivePartnership`), so it is already covered by DELETE §1.1. Listed here only for confirmation. |
| `testimony/[id]` | **keep** | Praise-wall permalink (`praise-card.tsx:64`) with its own OG image (`api/og/testimony`). Part of the core loop. |
| `browse/collections/[slug]` | **delete** | Collections are on Ron's DELETE list. This page is its public face (§1.8). |
| `admin/chms-sync` | **freeze** | ChMS admin tooling, so it belongs to the frozen church platform. |
| `admin/legal-verifications` | **freeze** | Nonprofit verification for churches, so it belongs to the frozen church platform. |
| `admin/feedback` | **keep** | `FeedbackWidget` in the root layout posts to `/api/v1/feedback`, and this page is its only reader. |
| `embed` widget (`(public)/embed/[churchSlug]/widget`, `api/v1/embed/[churchSlug]`) | **freeze** | Church-only. Ron's FREEZE list already names it. |
| `/prayed-for` | **keep** | In the user menu. It is the intercessor's half of the core loop, but it appears on neither of Ron's lists. |
| `/api/debug/*` (magic-link, seed-prayer, sentry) | **keep** | Already return 404 when `VERCEL_ENV=production`. e2e helpers use them. |
| `church-analytics.service.ts` | **delete** | Zero importers today (130 lines). It is dead even under the freeze. |

---

## 4. Work packages (parallel-safe; disjoint file sets)

WP-0 runs first, or merges last as the integrator. WP-1 to WP-5 own disjoint files and can run in parallel. If two packages need the same shared file, they hand WP-0 a one-line instruction rather than editing it.

| WP | Owner | Files owned (exclusive) | Test delta |
|---|---|---|---|
| **WP-0 Shared surface + switch** | Backend (+Frontend review) | new `src/lib/church-platform-switch.ts` (+ test); `src/proxy.ts`, `src/proxy.test.ts`; `src/app/layout.tsx`; `src/components/user-menu.tsx`; `src/app/sitemap.ts`; `next.config.ts`; `vercel.json`; `public/sw.js`; `src/app/admin/layout.tsx`; `src/lib/feature-flags.ts` (+test); `src/lib/analytics.ts` | +~10 (switch helper 3; proxy: frozen page 404, frozen API 404, `/api/v1/churches/search` not blocked, subdomain to apex when frozen, enabled passes through, matcher covers every `FROZEN_API_PREFIX`). `feature-flags.test` edited, count unchanged. |
| **WP-1 Prayer-detail extras** (adoptions, chains, check-ins, grief, audio, video) | Frontend | `p/[id]/page.tsx`, `prayer-card.tsx` (+ `PrayerCard` callers' adoption props), `prayer-form.tsx`, `prayer-testimony-dialog.tsx`; rm everything in §1.2-§1.5 and §1.9 audio/video. The `grief-anniversaries` cron is removed from `vercel.json` by WP-0. | −7 (audio 4, video 3) |
| **WP-2 Social pages + APIs** (partners, wrapped, world-prayer, map/SSE, praying-now, intercessor-care) | Backend | rm §1.1 (except the user-menu, analytics and vercel.json lines, which WP-0 owns), §1.6, §1.7; `email.service.ts` (`sendIntercessorCareEmail`) | −10 (wrapped 3, sse 3, prayer-map 4) |
| **WP-3 Public pages + collections** | Frontend | rm §1.8 dirs; `browse/page.tsx`; `collections.service.ts` / `prayer.service.ts` (move `getCategoryCounts`); rm collections APIs; rm `donation-prompt.tsx` | −11 (dpa 6, subprocessors 5) |
| **WP-4 Developer surface** | Backend | rm api-keys, v2, `api-key.service`(+test), `api-key-auth` | −5 |
| **WP-5 Freeze UI entry points** | Backend | `homepage.service.ts`, `find-a-church/[placeId]/page.tsx`, `api/cron/welcome-drip/route.ts` (+test), optional action guards in `chms.actions.ts` and `church-join.actions.ts`. Depends on WP-0's helper; stub the import path first. | +~2 |
| **WP-6 (only if Ron agrees, §3)** | Frontend | groups (move `copy-button` first), journal, `/billing`, push + Capacitor, `church-analytics.service`; WP-0 edits `PROTECTED_PREFIXES` and user-menu `/groups` | −3 (capacitor) |
| **WP-7 Verify** | QA → Reviewer | `npm run build`, `vitest`, Playwright e2e (8 specs, none touch removed pages); curl every removed and frozen URL in §1.10 and §2.2 against a preview deploy | — |
| **Later (not this sprint)** | Security → DevOps | `package.json` pruning: `web-push`, `@capacitor/*`, the map lib behind `prayer-map.tsx`, plus any recorder deps. Only after Security's upgrade lands. | — |

Shared-file conflicts to watch:
- `email.service.ts`: WP-2 only.
- `prayer-card.tsx`: WP-1 only.
- `vercel.json`: WP-0 only (it removes all 8 entries at once).

**Net tests:** 517 → about **484** with Ron's decided scope (−33 deleted, +~12 added, 0 edited away), and about **481** if WP-6 is approved. Frozen tests (~223) are unchanged and keep running.

---

## 5. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | **`public/sw.js` SHELL includes `/trust`.** `cache.addAll` rejects on any non-OK response, which breaks service-worker install for every visitor. | WP-0: drop `/trust` from SHELL and bump `CACHE`. Do not rely on the `/trust → /privacy` 308: a redirected response cached under `/trust` can break SW navigation serving. |
| R2 | Sitemap or Google-known URLs start returning 404 (`/docs/*`, `/help`, `/give`, `/press`, `/partners`, `/trust`, `/world-prayer`, `/map`) | 308 redirects in `next.config.ts` (§1.10), following the Sprint 27 precedent |
| R3 | `next.config.ts` redirects currently point *into* deleted or frozen paths (`/docs/paid → /docs/churches`, `/for-churches/demo → /for-churches`) | Repoint `/docs/paid → /about`; delete the demo redirect |
| R4 | **Existing bug (stabilize):** `morning-email.tsx:158`, `intercessor-thanks.tsx:57` and `grief-anniversary.tsx:62` link to `/settings/notifications`, which **does not exist** (only `/settings` and `/settings/export`). That is a broken notification-settings link in a live daily email. | Change `morning-email.tsx` to `/settings`; the other two are deleted. Separately, `email.service.ts:91` badge email links `/badges`, which is fine while badges are kept. |
| R5 | Emails already in inboxes link to removed pages (grief/intercessor link only `/p/` and `/my-prayers`, which is fine; church welcome/digest link `/church/*`, which now 404s) | Acceptable. Church admins are a frozen audience. |
| R6 | Auth: the proxy wraps `auth()`. Adding API matcher entries runs `auth()` on those routes (cost only). Widening the matcher to `/api` would wrap `/api/auth/[...nextauth]`. | Use the explicit-entry matcher only. A proxy test asserts that `/api/auth/signin` is not matched. |
| R7 | Prefix collision: `/api/v1/church` vs `/api/v1/churches` | Trailing-slash or exact matching in `isFrozenPath`, with a test |
| R8 | Freeze bypass through subdomain routing if `SUBDOMAIN_ROUTING=true` is ever set | The freeze check runs before the subdomain block, plus a test |
| R9 | Group and church prayers leaking to public feeds if a deleting engineer "cleans up" `groupId`/`churchId` filters | Hard rule at the top of this doc. Reviewer checks the `prayer.service.ts` diff. |
| R10 | OG cards: `/api/og/wrapped` removed (only `wrapped/[year]` used it). `og/card/[type]`, `og/prayer` and `og/testimony` stay. Social shares of `/wrapped/*` now 308 to `/my-prayers`. | None needed |
| R11 | Analytics: `trackForChurchesView` stays (frozen tracker). `trackPartnerMatch` is deleted (no callers). `analytics-redact` segments stay unchanged, so no test churn. Vercel Web Analytics loses the deleted-page paths. That is expected. | — |
| R12 | Privacy and legal copy: removing `/legal/subprocessors` takes away the public sub-processor list. `/about:111` still mentions "Churches can subscribe". | Legal/Copywriter follow-up: confirm `/privacy` names its processors, and fix the `/about` church copy (fast-lane copy edit). |
| R13 | `browse/page.tsx` loses collections but still needs `getCategoryCounts` | WP-3 moves it, and keeps the import compiling |
| R14 | Old notification rows of removed types (`partnership_*`, `chain_joined`, `group_joined`) | They render generically and link `/p/[id]` only. Keep the enum. |
| R15 | Stripe and PCO keep POSTing webhooks and get 404 | Acceptable for 6 users. Disable the endpoints in the Stripe and PCO dashboards (DevOps checklist item). |
| R16 | The rewrite-to-missing-path 404 for frozen pages may not return status 404 | WP-7 curl check, with a bare-404 fallback (§2.1) |

---

## 6. Before / after

| | Before | After DELETE (Ron's decided scope) | Reachable after FREEZE | If all §3 recs are accepted (reachable) |
|---|---|---|---|---|
| Pages | 80 | **61** (−19) | **33** (−28 frozen) | **28** (−groups 3, −journal 1, −billing 1) |
| API routes | 96 | **71** (−25) | **42** (−29 frozen) | **36** (−groups 5, −push 1) |
| Crons (`vercel.json`) | 13 | 10 | **5** | 5 |
| TS/TSX lines in `src/` (compiled) | ~50.9k | **~42.0k** (−~8.8k) | ~42.0k compiled / **~26k live** (~15.8k frozen) | ~39.9k compiled / **~24k live** (−~2.1k) |
| Vitest cases (approx) | ~517 | ~484 | ~484 (~223 of them cover frozen code) | ~481 |

---

## 7. Needs Ron (decisions blocking WP-6 only; WP-0 to WP-5 can start now)
1. User prayer groups (`/groups`): delete? (rec: delete)
2. `/journal`: delete? (rec: delete; it overlaps `/prayed-for`)
3. Badges: keep? (rec: keep; wired into the core interaction flow)
4. Push notifications + Capacitor mobile shell: delete? (rec: delete; already dead code)
5. `morning-email` cron: keep? (rec: keep, and fix its broken `/settings/notifications` link)
6. `welcome-drip` cron: keep the user branch? (rec: keep; the church branch is switched off by the freeze)
7. `prayer-followups` cron: keep? (rec: keep; it feeds the praise wall)
8. `ai.service`: keep? (rec: keep; core moderation and categorization)
9. `/billing` (Giving history): delete? (rec: delete; orphaned once `/give` is gone)
10. `/partner` dashboard: confirm delete as part of prayer partners (rec: delete)
11. `testimony/[id]`: keep? (rec: keep; praise-wall permalink)
12. `browse/collections/[slug]`: confirm delete with collections (rec: delete)
13. `admin/chms-sync`: freeze? (rec: freeze)
14. `admin/legal-verifications`: freeze? (rec: freeze)
15. `admin/feedback`: keep? (rec: keep; the feedback widget's only reader)
16. Embed widget: confirm freeze (rec: freeze)
17. `/prayed-for`: keep? (rec: keep; in the user menu, on neither list)
18. `/api/debug/*`: keep? (rec: keep; prod-gated, used by e2e)
19. `church-analytics.service.ts`: delete? (rec: delete; zero importers)
