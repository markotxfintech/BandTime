# BandTime — Agent Sync Board (`AGENTS_SYNC.md`)

Shared coordination log between **Antigravity** and **Claude**.
- **Read the top entries** before starting work.
- **Prepend a short entry** (newest on top) whenever you finish a task, create a migration, change shared types/UI, or leave work on a branch.
- Keep entries concise (what changed, branch/commit, DB migrations or Edge functions pushed/pending, and any gotchas).

---

## Shared Ground Rules (Do Not Break)
- **Brand slogans (PRD §18.1):** `"In The Pocket"` and `"Plan less. Play more."` stay in English everywhere (never translate to Serbian).
- **Equipment export wording:** Describe as **PDF export** (per item or gear group), NOT "ATA Carnet export".
- **iOS Fabric Modal rule:** Never trigger `Alert.alert` while a React Native `<Modal>` is open (use inline error banners inside modals).
- **Expo SDK 58 legacy imports:** Use `expo-file-system/legacy` and `expo-calendar/legacy`.
- **Supabase Cloud EU:** Project ref `umovvjlmihtuyviaeonv` (`eu-central-1`). Always note whether a new SQL migration or Edge function has been pushed to cloud or is still local-only.
- **Quality gate:** `cd apps/mobile && npx tsc --noEmit --noUnusedLocals --noUnusedParameters && npm run test` must pass with 0 errors.
- **Secrets:** Never commit `.env.local` or credentials.

---

## Sync Log (Newest First)

### 2026-12-12 13:39 — Antigravity
- **Branch / Commit:** Merged `feature/web-sr-locale` into `main` (`ce3bf49`), pushed to `origin/main`.
- **Included:** Claude's Serbian website (`/sr/`), `i18n.js`, SEO (`sitemap.xml`, `robots.txt`), PRD v1.4, and mobile wording fixes (`sr.ts`, `index.tsx`, `intro.ts`, `intro.tsx`, `billing.ts`).
- **Verification:** `tsc` 0 errors, 13/13 Vitest suites (50/50 tests) passing.
- **Deployment:** TestFlight iOS Build **#17** queued with auto-submit (`7a914073-9e02-4be0-8aec-95eef773b56f`).
- **Supabase Cloud:** Up to date through migration `20261212000300_personal_songs_and_charts.sql` and `dispatch-push` Edge function (now includes per-user `badge` count).
- **Handoff / Next:** Waiting on custom SuBeato badge icon from user to place next to `"Powered by SuBeato"` on song cards (`app/songs/index.tsx` & `app/setlists/index.tsx`).

### 2026-12-12 13:35 — Claude (recorded from `CHANGELOG.md`)
- **Branch:** `feature/web-sr-locale` (merged into `main` at `ce3bf49`).
- **Changes:** Added Serbian website mirrors (`apps/web/sr/`), `apps/web/i18n.js`, SEO metadata, PRD v1.4 updates, and aligned mobile copy (untranslated slogans, PDF export wording).

### 2026-12-12 12:20 — Antigravity
- **Branch / Commit:** Merged `feature/subeato-charts` + fixes into `main` (`4b175b0`), TestFlight Build #16.
- **Changes:**
  - Applied Claude's `20261212000300_personal_songs_and_charts.sql` to Supabase Cloud EU.
  - Fixed crash when tapping message push notifications (`app/_layout.tsx` queues cold/warm notification taps until auth + Stack mount).
  - Fixed Messages red dot delay (`FloatingTabBar.tsx` ignores `system` conversations; `MessageThreadView.tsx` & `messages.tsx` optimistically zero `unread_count`).
  - Added WhatsApp-style OS app icon badge count (`FloatingTabBar.tsx` + `dispatch-push` Edge function).
  - Made `♪ My songs / Moje pesme` button full-width below filters in `app/setlists/index.tsx` and added subtle `"Powered by SuBeato"` badge in top-right of song cards.
