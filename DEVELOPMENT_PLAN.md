# BandTime — Dependency-Ordered Development Plan (`DEVELOPMENT_PLAN.md`)

> **Version:** 1.0 (Pre-Implementation Review)  
> **Scope:** Phases 1–4 (MVP). Phase 5 (Post-MVP) is strictly excluded until explicit approval.  
> **Rule of Execution:** Deliver incrementally. Establish migrations, RPCs, fixtures, and pgTAP RLS/security tests **before** building UI for each phase. Never mark a task complete without passing its automated tests.

---

## 0. Current Gate: Architecture & Schema Approval (Pre-Code)

Before running `supabase init` or initializing Expo:
1. Review [`PRD_ANALYSIS.md`](./PRD_ANALYSIS.md) and confirm or override working defaults for **UD-01..UD-12** (especially **UD-03, UD-04, UD-05, UD-07, UD-09**).
2. Approve [`ARCHITECTURE.md`](./ARCHITECTURE.md) and [`DATABASE_SCHEMA.md`](./DATABASE_SCHEMA.md).
3. Confirm repository documentation preference (**UD-12**: keep `bandtime_prd_v1_0.md` untouched or also maintain `PRD.md`).

---

## 1. Phase 1 — Multi-Band Foundation, Auth, RBAC & Invitations

**Goal:** Bulletproof multi-band workspace isolation, authentication, profile privacy, invitations, member directory, and band switcher.

### Step 1.1 — Local Backend, CI & Companion Docs Setup
- Initialize `supabase/` project (`supabase init`) with local Docker PostgreSQL, Auth, Storage, Realtime, and Edge Functions.
- Initialize `CHANGELOG.md` and `ACCEPTANCE_CRITERIA.md` (traceability table for `AC-01`..`AC-26`).
- Configure GitHub Actions CI workflow: SQL migration verification + `supabase test db` (pgTAP) + TypeScript typecheck + unit tests.

### Step 1.2 — Phase 1 Database Migrations & RPCs
- `0001_phase1_enums_and_helpers.sql`: Extensions, Phase 1 enums, `set_updated_at()`, `is_band_member()`, `is_band_admin()`, `is_band_owner()`, `shares_active_band_with()`.
- `0002_phase1_identity_and_bands.sql`: `profiles`, `user_private_contacts`, `user_preferences`, `user_privacy_settings`, `bands`, `band_members`, `band_member_instruments`, `band_invitations`, `audit_logs`, constraints, indexes, and triggers (`trg_auth_user_created`, `trg_prevent_orphan_band_owner`, `trg_band_member_status_revoked`).
- `0003_phase1_rls_and_storage.sql`: All Phase 1 table RLS policies + private `avatars` and `band-assets` bucket policies.
- `0004_phase1_rpcs.sql`: `create_band`, `get_band_member_directory`, `create_band_invitation`, `accept_band_invitation`, `update_member_role`, `transfer_band_ownership`, `remove_band_member`, `leave_band`, `delete_band`.

### Step 1.3 — Multi-Band Test Fixtures & Phase 1 pgTAP Security Suite
- Create `supabase/seed.sql` with canonical fixtures from PRD Appendix A:
  - **User A:** Owner of **Band A**, Member of **Band B**.
  - **User B:** Admin of **Band B** only.
  - **User C:** Authenticated user with zero band memberships.
- Write and run `supabase/tests/01_phase1_rls_and_rbac.test.sql`:
  - `AC-01`: Creating Band A makes User A Owner automatically.
  - `AC-02`: Accepting email/link invitation creates membership once; duplicate acceptance is idempotent; expired/revoked/wrong-email invites rejected.
  - `AC-04`: User A (Member in Band B) cannot remove anyone in Band B; User B (Admin in Band B) cannot remove Band B's Owner or promote to Admin.
  - `AC-13`: User B and User C cannot read Band A rows, Band A storage assets, or User A's `user_private_contacts`.
  - `AC-20`: User A leaves Band B → Band B access revoked immediately, Band A retained.
  - `AC-21`: User A cannot leave Band A while Owner without transferring ownership or deleting Band A.
  - Column-privacy verification: `address` hidden by default; `email`/`phone` obey `user_privacy_settings`.

### Step 1.4 — Mobile App Initialization & Design System
- Author `DESIGN_SYSTEM.md` (color tokens for light/dark themes, band color palette with WCAG AA contrast verification, typography, spacing, accessible component states: loading/error/retry/empty).
- Initialize `apps/mobile` with Expo SDK 58, TypeScript (`strict: true`), Expo Router, TanStack Query, React Hook Form + Zod, `expo-secure-store`, `expo-sqlite`, and `i18next` (`en`).
- Generate typed Supabase schema (`supabase gen types typescript`).
- Build encrypted offline storage adapter, active-band context provider, auth session guard, and Realtime `user:{uid}` revocation listener (cache purge on revocation/logout).

### Step 1.5 — Phase 1 Edge Functions & Mobile Screens
- Edge Functions: `send-invite-email` (via Custom SMTP), `export-user-data`, `delete-account` (blocks if owning active bands).
- Auth screens: Sign-in (email/password, Google, Apple), Registration, Email Verification, Forgot/Reset Password, Post-OAuth Profile Completion.
- Navigation shell: 5 primary tabs (`Home`, `Calendar`, `Polls`, `Messages`, `More`) + top **Band Switcher** (persists `activeBandId`, verifies `AC-03` & `AC-24`).
- Feature screens: Profile & Privacy settings, Band Creation & Settings, Invitations (create email/link, resend, revoke, deep-link accept), Member Directory (search by name/role/instrument) & Member Detail, Role Management, Transfer Ownership, Leave/Delete Band, Account Deletion.
- **Phase 1 Exit Gate:** All Phase 1 pgTAP tests, unit tests, and manual multi-device sync check (`AC-01`–`AC-04`, `AC-13`, `AC-20`, `AC-21`, `AC-24`) pass.

---

## 2. Phase 2 — Events, Structured Polls, Recommendation Engine & Cross-Band Calendar

**Goal:** Deliver BandTime's core product value — structured availability voting, deterministic recommendations, transactional poll resolution, and unified personal calendar with privacy-preserving cross-band conflict detection.

### Step 2.1 — Formal Business Rules Spec & Phase 2 Migrations
- Author `BUSINESS_RULES.md` documenting exact formulas and edge cases for poll eligibility, ranking, ties, conflict severity, travel buffers, and RSVP resets.
- `0005_phase2_events_and_proposals.sql`: `events`, `event_participants`, `event_proposals`, `event_reminders`, triggers (`trg_event_material_change_and_cancel`, `trg_validate_event_participant_member`).
- `0006_phase2_polls_and_votes.sql`: `polls`, `poll_options`, `poll_participants`, `poll_votes`, triggers (`trg_validate_poll_vote`, `trg_prevent_publish_poll_without_two_options`).
- `0007_phase2_calendar_and_conflicts.sql`: `personal_events`, `user_conflicts`.
- `0008_phase2_rls_and_rpcs.sql`: Phase 2 RLS policies + RPCs (`confirm_event`, `set_event_rsvp`, `publish_poll`, `submit_poll_vote`, `get_poll_recommendations`, `resolve_poll`, `recalculate_user_conflicts`, `get_unified_calendar`) + `pg_cron` jobs (`close-expired-polls`, `complete-past-events`).

### Step 2.2 — Phase 2 Automated Tests (pgTAP + Unit)
- Extend `seed.sql` with overlapping Band A & Band B events, User A private busy event, and a 5-musician scheduling poll with a required drummer (reproducing the PRD §6 worked example).
- Write and run `supabase/tests/02_phase2_polls_events_conflicts.test.sql`:
  - `AC-05`: Publishing poll transitions `draft → open`, snapshots participants, queues notifications.
  - `AC-06` & `AC-07`: Voting separately per slot and updating vote before deadline recalculates ranking.
  - `AC-08`: Required drummer voting `unavailable` or `null` marks option ineligible (`is_eligible = false`).
  - `AC-09`: Any pending vote sets `is_preliminary = true`; tie-breaking and `is_tied` labels verified.
  - `AC-10` & `AC-22`: Resolving scheduling poll confirms event once; concurrent/duplicate resolution calls produce zero duplicate events.
  - `AC-11`, `AC-12`, `AC-25`: Same-band overlap, cross-band overlap, personal busy overlap, adjacent intervals (no overlap), and optional travel buffer warning verified.
  - `AC-14`: Material edit (date/time/location) on confirmed event resets RSVPs to `no_response` and increments `event_version`.
  - `AC-19`: Cancelling event cancels pending reminders and clears resolved conflicts.
  - `AC-23`: Voting 1 second past `deadline_at` or on `closed` poll is rejected server-side.
  - `AC-26`: User A has private conflict in Band A; User B (Admin of Band B) sees **zero** conflict count/details when User A has `share_cross_band_conflict_indicator = false`, and sees only a generic indicator (no Band A name/details) when opted in.
  - Results visibility enforcement: direct `SELECT` on `poll_votes` blocked when `results_visibility = 'after_close'` while poll is open.

### Step 2.3 — Phase 2 Mobile UI & Offline Read Caching
- **Band Dashboard & Personal Dashboard (Home tab):** Next event, active polls, upcoming events, attendance overview, outstanding votes, invitations, conflicts, quick vote & RSVP actions.
- **Calendar Tab:** Unified Personal Calendar (`All Bands`, `Selected Band`, `Personal Events`) with Day, Week, Month, and Agenda views; filters (band, confirmation status, proposed slots); band colors; private availability CRUD; conflict badges & detail sheet; offline SQLite persistence + stale banner.
- **Events Screens:** Event List, Event Detail (offline-readable, RSVP bar, participants, conflict banner), Event Editor (Admin), Member Date Proposal form & Admin approval queue.
- **Polls Screens:** Poll List, Poll Editor (Date/Time, Location, Event Option, General, Song Selection; required participants, min attendance, deadline, visibility), Poll Voting & Results Screen (preliminary badge, tie indicator, unmet requirements explanation, Admin resolution flow with ineligible-override warning).
- **Phase 2 Exit Gate:** All Phase 1 + Phase 2 pgTAP & client tests pass (`AC-05`–`AC-12`, `AC-14`, `AC-19`, `AC-22`, `AC-23`, `AC-25`, `AC-26`).

---

## 3. Phase 3 — Communication, Notifications & Scheduled Reminders

**Goal:** Independent band messaging channels, in-app Notification Centre, Expo push notifications, and idempotent event/poll reminders.

### Step 3.1 — Phase 3 Database Migrations, Realtime & Cron
- `0009_phase3_messaging.sql`: `conversations`, `messages`, `message_reactions`, `message_reads`, `attachments`, default channel trigger (`trg_band_create_default_channels`), `can_access_conversation()`, `mark_conversation_read()`.
- `0010_phase3_notifications_and_push.sql`: `notifications`, `notification_deliveries`, `notification_preferences`, `device_tokens`, notification-enqueue triggers for all PRD §10 high/normal events, and `pg_cron` jobs (`process-due-reminders`, `send-poll-deadline-reminders`, `dispatch-push-batch`).
- `0011_phase3_rls_and_storage.sql`: Messaging/notification RLS, `band-attachments` private storage policies, and `supabase_realtime` publication configuration.

### Step 3.2 — Phase 3 Edge Functions & Automated Tests
- Edge Function: `dispatch-push` (claims pending `notification_deliveries` via `FOR UPDATE SKIP LOCKED`, batches to Expo Push API, checks receipts, deactivates invalid tokens, strips private fields from push payloads).
- Write and run `supabase/tests/03_phase3_messaging_and_notifications.test.sql`:
  - `AC-18`: Messages sent in Band A General/Announcements/Event Discussion are invisible to Band B Admin and non-members; Event Discussion is invisible to non-invited band members; Members cannot post in Announcements or System channels.
  - Reminder idempotency & cancellation (`AC-19`): Rescheduling an event cancels old reminders and schedules new ones; cancelling cancels all; duplicate worker runs send zero duplicate notifications.
  - Privacy verification: Push payload builder never emits private contact fields or cross-band event details.

### Step 3.3 — Phase 3 Mobile UI
- **Messages Tab:** Channel list per active band (`General Chat`, `Announcements`, `Event Discussions`, `System Messages`) with unread badges; message thread with cursor pagination, replies, reactions, pinning, edit/soft-delete own messages, attachments (signed URLs), and Realtime updates.
- **Notifications & Preferences:** In-app Notification Centre (filter unread/all, mark read, deep-link re-verifying active membership), Per-Band Notification Preferences (chat mute, category toggles, critical-alerts control, custom event reminder offsets), Expo Push permission & device token registration/unregistration.
- **Phase 3 Exit Gate:** All Phase 1–3 pgTAP, Edge Function, and mobile tests pass (`AC-18`, `AC-19` reminders, deep-link revocation checks).

---

## 4. Phase 4 — Equipment Inventory, Sharing, Song Library & Setlists

**Goal:** Personal and band-owned equipment inventory with privacy-controlled multi-band sharing, event packing checklists with cross-band allocation warnings, band song repertoire, and drag-and-drop setlists linked to events.

### Step 4.1 — Phase 4 Database Migrations & RPCs
- `0012_phase4_equipment.sql`: `equipment`, `equipment_private_details`, `equipment_band_access`, `event_equipment`, constraints (`has_serial_number` ↔ `quantity = 1`, currency required for monetary values, max 5 photos trigger `trg_limit_equipment_photos`), triggers (`trg_sync_equipment_serial_flag`, `trg_validate_equipment_band_access`, `trg_equipment_access_revoked`, `trg_validate_event_equipment`).
- `0013_phase4_repertoire_and_studios.sql`: `songs`, `song_suggestions`, `setlists`, `setlist_items` (with medley chaining), `event_setlists`, `setlist_notification_debounce`, shared `rehearsal_studios` directory table, plus `ALTER TABLE poll_options` FK to `song_suggestions`, and `pg_cron` jobs (`flush-debounced-setlist-alerts` + quarterly `sync-rehearsal-studios` OpenStreetMap/Overture Edge Function trigger).
- `0014_phase4_rls_storage_rpcs.sql`: Phase 4 RLS policies (including global `rehearsal_studios` read + community insert), `equipment-files` private storage bucket policies (`shared/` vs `private/`), and RPCs (`get_band_equipment_inventory`, `assign_event_equipment`, `reorder_setlist_items`, `duplicate_setlist`, `search_rehearsal_studios`).

### Step 4.2 — Phase 4 Automated Tests
- Extend `seed.sql` with User A's serialized guitar shared with Band A and Band B, private purchase price/invoice, band repertoire songs, and a setlist linked to an upcoming gig.
- Write and run `supabase/tests/04_phase4_equipment_and_repertoire.test.sql`:
  - `AC-15`: Personal guitar stored once (`equipment`), shared with Band A and Band B via two `equipment_band_access` records; private financial/serial/invoice data hidden unless explicitly enabled.
  - `AC-16`: Revoking Band B sharing immediately cuts Band B RLS access to live equipment & files, flags future event assignments, and retains non-private historical snapshots on past events.
  - Cross-band equipment overlap: assigning same serialized guitar to overlapping Band A and Band B events warns User A with details and gives Band B Admin only a generic allocation warning (no Band A leak).
  - Currency & weight totals: separates totals by ISO currency and counts items missing values/weights.
  - `AC-17`: Updating/reordering a setlist linked to an upcoming event queues debounced notification to relevant event participants.
  - Cross-band isolation: Band A setlist cannot reference Band B song or link to Band B event (composite FK rejection).

### Step 4.3 — Phase 4 Mobile UI
- **Equipment Screens (More → Equipment & Personal Gear):** Personal vs. Band inventory list, filters by category/ownership, equipment detail & editor (dimensions, kg/lb weight, currency-grouped valuation summary, private invoice upload, band sharing manager with field-level toggles), and Event Equipment assignment + packing checklist (with responsible person & overlap warning banner).
- **Songs & Setlists Screens (More → Songs / Setlists):** Repertoire list (search/filter by rehearsal status, key, tempo), Song Detail & Editor (lyrics/notes, chord sheet, reference links, attachments), Member Song Suggestions & Admin accept/convert-to-poll flow, Setlist Builder (drag-and-drop reorder, breaks, encore section, medley chaining, duplicate list, total known duration + unknown-duration indicator, link to events, **Setlist PDF export** via `expo-print` / `expo-sharing`, and **Active Live Stage Mode** with Yellow `Now playing` timer card + dimmed complementary Previous & Next 2 song/key cards).
- **Rehearsal Studios Directory (More → Rehearsal Studios & Event/Poll Location Picker):** Cascading `Region / country → Town / city → Part of town / area` search backed by BandTime's quarterly OpenStreetMap/Overture-synced `rehearsal_studios` table + in-app **Add unlisted studio** community form (`09.3`), with one-tap `Use for rehearsal / event`, `Add as poll location option`, and free Google/Apple Maps deep-linking.
- **Phase 4 Exit Gate:** Full Phase 1–4 regression suite passes (`AC-01` through `AC-26` all green).

---

## 5. MVP Release Gate & Verification Checklist

Before tagging `v1.0.0-mvp` or shipping beta builds (TestFlight / Google Play Internal Testing):
1. **100% Acceptance Criteria Coverage:** Every criterion `AC-01` through `AC-26` mapped in `ACCEPTANCE_CRITERIA.md` to passing automated tests (pgTAP + Vitest/RNTL) and verified on both iOS and Android builds.
2. **Security Audit Pass:**
   - Zero `public` storage buckets; signed URLs verified to fail after membership revocation.
   - Zero `service_role` keys in client bundle.
   - Direct PostgREST queries tested as User A, User B, and User C against every table in `public`.
   - Realtime revocation tested live on two devices (remove User A from Band B → Band B cache cleared immediately).
3. **Resilience & UX Pass:**
   - Offline Calendar & Event Detail reading tested in Airplane Mode + reconnect refresh.
   - Light/dark themes, 12/24h formats, kg/lb conversion, dynamic font sizes, and screen-reader labels verified.
   - Database backup/restore drill verified on Supabase staging.
4. **Scope Guard:** Confirm zero Phase 5 features were introduced without explicit approval.

---

## 6. Phase 5 (Post-MVP — Final Milestone Candidate): Studio Portal (`rehearsal.bandtime.app`)

> **Status:** Captured for post-MVP roadmap (do **not** implement during Phases 1–4; Phase 4's `rehearsal_studios` table is already structured to connect cleanly later without schema rewrites).

- **Concept:** Dedicated web portal at `rehearsal.bandtime.app` for rehearsal studio owners, linked directly to BandTime's scheduling engine.
- **Core Capabilities:**
  - **Studio & Room Management:** Studio owners claim/verify their studio (`rehearsal_studios`) and manage individual rooms (`studio_rooms`), operating hours, and pricing.
  - **Two-Way Real-Time Availability:** Bands creating an event or scheduling poll see live room availability; confirming a rehearsal reserves the slot and immediately notifies the studio owner with the reserving band & contact details.
  - **Manual Walk-In / Phone Blocks:** Studio owners can block any room/time slot directly in the portal so bands cannot book already-taken slots.
  - **Hard Double-Booking Prevention:** PostgreSQL `EXCLUDE USING gist (room_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&)` constraint ensures atomic zero-overlap booking at the database layer.
  - **Strict Privacy Isolation:** Studio owners see only booking metadata for their own rooms (band name, booking contact, slot time, status) — never band chats, setlists, polls, or private musician data.

