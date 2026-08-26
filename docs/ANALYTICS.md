# Analytics & the /stats dashboard

First-party, privacy-respecting usage analytics. **The `/stats` dashboard is deliberately
private-by-obscurity**: it is not linked from any navigation, is marked `noindex`, and shows
aggregate counts only — but it is technically reachable by anyone who knows the URL, which is
acceptable because nothing on it is sensitive (no raw rows, no PII, counts only). This document
is the single place that explains how the whole system fits together.

## Where to look

| What | Where |
|---|---|
| Dashboard | `https://<site>/stats` (unlinked, noindex; revalidates every 5 min) |
| Hosted analytics | Vercel dashboard → project → Analytics (page views, referrers, geo) |
| Raw events table | `app_events` (Supabase — service role only; anon cannot read it) |
| Aggregates | `app_events_daily`, `app_events_visits_daily` (anon-readable rollups) |
| Heartbeat | `app_events_rollup_meta.refreshed_at` (stamped by every rollup refresh) |

## The two sinks

1. **Vercel Web Analytics** (hosted, cookieless). `<Analytics/>` in `web/app/layout.tsx`
   auto-tracks page views; custom interaction events (`match_opened`, `follow_toggled`,
   `filter_changed`, `mix_surprise`, `mix_share`) are sent via `track()` from client components.
   Lives in Vercel's dashboard; we don't own the data.
2. **First-party Supabase sink** (the data we own). `web/components/Tracker.tsx` beacons a
   `page_view` per navigation to `POST /api/track` (`web/app/api/track/route.ts`), which
   validates against the event allowlist (`web/lib/trackEvents.ts`), screens bots by UA,
   rate-limits per IP (best effort, per instance), bounds `meta` to 1 KB, and inserts into
   `app_events` with the **anon key under an INSERT-only RLS policy**.

## Privacy posture (the part that must not regress)

- **No cookies, no accounts, no PII.** The only identifier is an ephemeral per-tab id in
  `sessionStorage` (gone when the tab closes), used solely to count distinct visits.
- **Raw rows are unreadable from the browser**: `app_events` has no anon SELECT policy.
  Anon reads only the two rollup tables (aggregates) and the heartbeat.
- **Abuse is bounded at the database**, not just the route: the RLS insert policy re-validates
  the event allowlist, path/session lengths, ≤1 KB `meta`, and rejects timestamps outside
  ~now (±1 h/5 min) — so even direct REST inserts with the public anon key can't bloat storage
  or backdate history. (Migration `0011_app_events_hardening.sql`.)

## The rollup pipeline

A `pg_cron` job (`refresh-app-events-rollups`, every 5 minutes) calls
`refresh_app_events_rollups()` — SECURITY DEFINER, not anon-callable — which:

1. prunes raw events older than **180 days** (finalized daily aggregates persist, so no
   aggregate history is lost);
2. **incrementally** recomputes only the last 3 UTC days of both rollup tables (constant work
   regardless of table size);
3. stamps the heartbeat.

`/stats` reads the heartbeat and shows a **"Rollup stalled"** warning when it is more than
30 minutes old — the fix is usually re-enabling the pg_cron job
(`select * from cron.job where jobname = 'refresh-app-events-rollups'`).

## Decisions on record

- **Keep `/stats` private/unlinked** (owner's call, 2026-07-08). It can be made public later by
  simply linking it from the footer/nav and removing `robots: noindex` in
  `web/app/stats/page.tsx` — the data shown is already aggregate-only and safe to publish.
- The event allowlist is enforced in three places on purpose (client `trackEvents.ts`, the
  route, and the RLS policy + table CHECK). Adding a new event type means updating all three
  plus the `EVENT_LABEL` map in `web/app/stats/page.tsx`.

---

## Audience analytics (admin → Audience, shipped 2026-07-31)

First-party only: no Google Analytics, no third-party SDK, no cookie added. `/api/track`
enriches each `page_view` server-side from **Vercel's geo headers** (country/region/city —
the IP itself is never stored) plus a coarse in-house user-agent bucket (`web/lib/ua.ts`),
and writes a row to **`page_views`**. Referrer and UTM attach only to the **first view of a
session**, so source counts read as visits rather than inflated page views.

`page_views` has **RLS enabled with zero policies** — only the service role can read or write
it, so no browser can read or forge audience data. The admin API aggregates it
(`/api/admin/audience`) into country / city / device / OS / browser / referrer / campaign /
top-page splits over 7, 30 or 90 days.

**The native app is deliberately absent from this.** The Apple privacy label declares that
the app collects **no Usage Data**, so the app runs no analytics at all. Its panel in the
Audience tab is built from data we already hold under App Functionality — push device
registrations by platform. Adding real in-app analytics is a *future release* that must ship
the label update (Usage Data → Product Interaction) in the same version.
