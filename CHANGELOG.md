# BandTime — Changelog (`CHANGELOG.md`)

All notable changes to BandTime are documented in this file.

## [Unreleased] — Website Serbian localization & PRD v1.4 (2026-12-12, branch `feature/web-sr-locale`)

> **Note for Antigravity / AI agents:** this work is done – do not redo or revert it. Rules live in PRD §18.1 and §18.6.

### Added
- **Serbian website (`apps/web/sr/`):** Latin-script mirrors of `/`, `/support`, `/privacy`, `/terms` at `/sr/…`.
- **`apps/web/i18n.js`:** EN/SR switcher logic, saved choice (`localStorage.bandtime_lang`), first-visit redirect for `sr/hr/bs/sh/cnr` browsers, in-place translation (`BT.localize`, `BT.t`) for `/confirmed`, `/join`, `/open` (their URLs are unchanged).
- **SEO:** `canonical`, `hreflang` (`en`/`sr`/`x-default`), `og:locale`, `apps/web/sitemap.xml`, `apps/web/robots.txt`.
- EN/SR switch styles and tighter header spacing for medium and small widths (`apps/web/styles.css`).

### Changed
- Website copy (English and Serbian) uses the spaced en dash "–" instead of the em dash "—".
- Slogans *"In The Pocket"* and *"Plan less. Play more."* stay in English on Serbian pages.
- Removed the incorrect "ATA Carnet export" claim from the website (home, pricing, support, terms – EN and SR); the feature is now described as *"Gear Inventory & PDF Document Export"* (PDF sheets per item or gear group).
- **Mobile app:** same correction in the paywall feature list (`src/lib/billing.ts` → "Gear Inventory, Gear Groups & PDF Exports") and the Equipment intro slide (`src/lib/intro.ts`, Serbian in `app/intro.tsx`).
- **PRD v1.4 (`bandtime_prd_v1_0.md`):** Serbian added as a shipped language (§1, §12, §15); new §18.6 Website Localization; slogan rule (§18.1); §18.4 rewritten to match the live landing page; §18.5 lists all functional routes incl. `/open` and the `/sr/` legal mirrors; duplicate section 15 renumbered (Touring §16, Files §17, Website §18, Monetization §19); Phase 5 and open decisions cleaned up; member swipe (§16.4) aligned with §17.3.

- **Mobile app:** Serbian copy keeps the slogans in English (`apps/mobile/src/i18n/sr.ts` `brand.slogan` / `heroSubheadline`, Home tagline in `app/(tabs)/index.tsx`), per PRD §18.1.

## [Unreleased] — Phase 4.5 / v1.1 (Touring Documents, Member Tiers, Setlist Hold+Drag & Event Itinerary Foundation)

### Added
- **Event Itinerary & Transport Backend (`20261206000100_event_itinerary_and_transport.sql`):**
  - Extended `public.events` with `departure_city`, `destination_city`, and `logistics_notes` (pinned trip reminders such as *"Bring passports..."*).
  - Extended `public.event_participants` to support event-only guests/crew (`user_id` nullable + `guest_full_name`, `event_role`, `event_phone`) and independent `outbound` / `return` travel assignments with cross-event composite FKs and vehicle-delete directional reset trigger.
  - Added `event_vehicles`, `event_drivers`, `event_vehicle_drivers`, `event_itinerary_activities`, `event_activity_participants`, BandTime RLS policies, and `import_band_members_to_event` RPC.
  - Added pure domain logic, Print PDF HTML generator (`apps/mobile/src/lib/itinerary.ts`), typed Supabase API (`apps/mobile/src/api/itinerary.ts`), and 6 Vitest tests (`apps/mobile/__tests__/itinerary.test.ts` — **27/27 mobile tests passing**).
- **Touring & UX Enhancements:**
  - Personal Touring Documents (`20261205000200_user_personal_documents.sql`, `app/settings/documents.tsx`) with Passport / Personal ID / Musician License photos, PDF export, and `document_share_logs`.
  - Equipment Gear Groups & Band Admin read-only ATA Carnet valuation/serial access (`20261205000100_equipment_admin_carnet_and_groups.sql`).
  - Member Permanent / Reserve tiers, admin filters, swipe actions & edit sheet (`20261205000400_member_tiers_and_admin_edit.sql`, `app/band/members.tsx`).
  - Single-date scheduling polls (`20261205000300_allow_single_date_poll.sql`), blurred high-contrast modals (`ModalBackdrop`, `BandAlertHost`), live Setlist song autocomplete, and zero-rerender native **Hold + Drag** setlist reordering (`SwipeRightDeleteRow.tsx`).
- **Figma Design System Sync (`54KrFdJSuRZjhiwAC5Yq7B`):**
  - Added Section `10. Touring, Groups & Member Management` (`61:205`) and Section `11. Event Itinerary & Transport` (`69:205`, 4 mobile screens).

## [Unreleased] — Phase 4 (Equipment Inventory, Multi-Band Sharing, Repertoire, Setlists, Live Stage & Rehearsal Studios)

### Added
- **Supabase Backend (Phase 4 Migrations):**
  - `20261204001200_phase4_equipment.sql`: Phase 4 enums, `equipment` (including `color`), `equipment_private_details`, `equipment_band_access`, `event_equipment`, serial-number `quantity = 1` sync trigger, hard max-5-photos trigger (`trg_limit_equipment_photos`), sharing/revocation triggers (preserving past event snapshots per `AC-16`), and membership-revocation auto-cleanup hook.
  - `20261204001300_phase4_repertoire_and_studios.sql`: `songs` (key, version, author, streaming links), `song_suggestions` (+ `poll_options` cross-phase FK), `setlists`, `setlist_items` (with medley chaining), `event_setlists` (composite cross-band FKs), `setlist_notification_debounce` + `flush_debounced_setlist_alerts()` (`AC-17`), and shared global `rehearsal_studios` directory.
  - `20261204001400_phase4_rls_storage_rpcs.sql`: Default-deny Phase 4 RLS (including global `rehearsal_studios` read + community insert), private `equipment-files` storage bucket policies (`shared/` vs `private/`), and RPCs (`get_band_equipment_inventory`, `get_band_equipment_valuation_summary`, `assign_event_equipment` with privacy-safe overlap warnings, `reorder_setlist_items`, `duplicate_setlist`, `search_rehearsal_studios`).
- **Edge Function:** `supabase/functions/sync-rehearsal-studios/index.ts` (quarterly OpenStreetMap Overpass sync worker, ODbL-compliant, idempotent upsert preserving community entries).
- **Phase 4 Automated Tests:** `supabase/tests/04_phase4_equipment_and_repertoire.test.sql` (**25/25 passing**, total **116/116 pgTAP** across Phases 1–4) and `apps/mobile/__tests__/repertoire.test.ts` (**21/21 Vitest passing**).
- **Phase 4 Mobile App:** Equipment Inventory & Multi-Band Sharing (`app/equipment/index.tsx`), Song Library & Setlist Creator (`app/setlists/index.tsx`), Setlist Builder with Medleys & native PDF Export via `expo-print` + `expo-sharing` (`app/setlists/[id]/index.tsx`), **Active Live Stage — Now Playing Mode** with Yellow active card + dimmed complementary Previous & Next 2 cards + countdown timer (`app/setlists/[id]/stage.tsx`), and Shared Rehearsal Studios Directory with cascading Region/Town/Part-of-town filters & community additions (`app/studios/index.tsx`).

## [Unreleased] — Phase 3 (Communication, Notifications & Scheduled Reminders)

### Added
- **Supabase Backend (Phase 3 Migrations):**
  - `20261204000900_phase3_messaging.sql`: Phase 3 enums, `conversations`, `messages`, `message_reactions`, `message_reads`, `attachments`, auto-channel creation triggers (`trg_band_create_default_channels`, `trg_event_create_discussion_channel`), and message mutation/pinning guard trigger.
  - `20261204001000_phase3_notifications_and_push.sql`: `notifications`, `notification_deliveries`, `notification_preferences`, `device_tokens`, idempotent `_enqueue_notification()`, domain notification triggers (messages, announcements, polls, events, conflicts), and `FOR UPDATE SKIP LOCKED` reminder workers (`process_due_reminders`, `send_poll_deadline_reminders`).
  - `20261204001100_phase3_rls_and_storage.sql`: Default-deny Phase 3 RLS (`can_access_conversation` participant scoping, read-only `system`, Admin-only `announcements`, `service_role`-only `notification_deliveries`), private `band-attachments` storage bucket (10 MB, MIME allowlist), `supabase_realtime` publication setup, and RPCs (`mark_conversation_read`, `toggle_message_pin`, `soft_delete_message`, `mark_notifications_read`, `get_band_conversations_with_unread`, `claim_pending_push_deliveries`).
- **Edge Function:** `supabase/functions/dispatch-push/index.ts` (privacy-sanitized Expo Push batch dispatcher with invalid-token deactivation and retry scheduling).
- **Phase 3 Automated Tests:** `supabase/tests/03_phase3_messaging_and_notifications.test.sql` (**24/24 passing**, total **91/91 pgTAP** across Phases 1–3) and `apps/mobile/__tests__/notifications.test.ts` (**16/16 Vitest passing**).
- **Phase 3 Mobile App:** Band Messages channel list (`app/(tabs)/messages.tsx`), Realtime Message Thread with reactions/pinning/replies/soft-delete (`app/messages/[id].tsx`), In-App Notification Centre with active-band deep-link guard (`app/notifications/index.tsx`), and Per-Band & Global Notification Preferences (`app/notifications/preferences.tsx`).

## [Unreleased] — Phase 2 (Events, Structured Polls, Recommendations & Cross-Band Calendar)

### Added
- **Formal Rules Catalog:** `BUSINESS_RULES.md` covering poll eligibility, deterministic ranking, tie detection, conflict severity, optional travel buffers, and material-edit RSVP resets.
- **Supabase Backend (Phase 2 Migrations):**
  - `20261204000500_phase2_events_and_proposals.sql`: Phase 2 enums, `events`, `event_participants` (with `rsvp_note`), `event_proposals`, `event_reminders`, and member-validation trigger.
  - `20261204000600_phase2_polls_and_votes.sql`: `polls`, `poll_options`, `poll_participants`, `poll_votes`, publish ≥2 options guard, and server-side deadline/closed/mode vote validator.
  - `20261204000700_phase2_calendar_and_conflicts.sql`: Private `personal_events` and canonical-pair `user_conflicts`.
  - `20261204000800_phase2_rls_and_rpcs.sql`: Default-deny Phase 2 RLS policies (including strict `poll_votes` visibility enforcement), cross-band conflict engine (`recalculate_user_conflicts`), material-change & cancellation triggers, membership-revocation hooks, and authoritative RPCs (`create_event`, `confirm_event`, `cancel_event`, `set_event_rsvp`, `review_event_proposal`, `publish_poll`, `submit_poll_vote`, `get_poll_recommendations`, `close_poll`, `resolve_poll`, `get_unified_calendar`, `close_expired_polls`, `complete_past_events`).
- **Phase 2 Automated Tests:** `supabase/tests/02_phase2_polls_events_conflicts.test.sql` (**40/40 passing**, total **67/67 pgTAP** with Phase 1) and `apps/mobile/__tests__/scheduling.test.ts` (**13/13 Vitest passing**).
- **Phase 2 Mobile App:** Live Home Dashboard (`app/(tabs)/index.tsx`), Expandable Week/Month Unified Calendar (`app/(tabs)/calendar.tsx`), Event Detail & RSVP with inline `Not going` explanation (`app/event/[id].tsx`), Event/Proposal/Private Busy Block form (`app/event/new.tsx`), Polls List (`app/(tabs)/polls.tsx`), Poll Voting & Recommendation Results (`app/poll/[id].tsx`), and Poll Creator (`app/poll/new.tsx`).

## [Unreleased] — Phase 1 (Multi-Band Foundation)

### Added
- **Architecture & Specifications:** `PRD_ANALYSIS.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `DEVELOPMENT_PLAN.md`, `DESIGN_SYSTEM.md`, `ACCEPTANCE_CRITERIA.md`.
- **Supabase Backend (Phase 1 Migrations):**
  - `20261204000100_phase1_enums_and_helpers.sql`: Phase 1 enums, `set_updated_at()`, and `SECURITY DEFINER STABLE` RLS helper functions (`is_band_member`, `is_band_admin`, `is_band_owner`, `shares_active_band_with`).
  - `20261204000200_phase1_identity_and_bands.sql`: `profiles`, `user_private_contacts`, `user_preferences`, `user_privacy_settings`, `bands`, `band_members`, `band_member_instruments`, `band_invitations`, `audit_logs`, constraints, partial unique indexes, and integrity triggers (`trg_auth_user_created`, `trg_guard_band_member_mutations`, `trg_band_member_status_revoked`).
  - `20261204000300_phase1_rls_and_storage.sql`: Default-deny RLS policies across all Phase 1 tables and private storage bucket policies (`avatars`, `band-assets`).
  - `20261204000400_phase1_rpcs.sql`: Transactional `SECURITY DEFINER` RPCs (`create_band`, `get_band_member_directory`, `create_band_invitation`, `accept_band_invitation`, `revoke_band_invitation`, `update_member_role`, `transfer_band_ownership`, `remove_band_member`, `leave_band`, `delete_band`).
- **Fixtures & Security Tests:** `supabase/seed.sql` (canonical Users A/B/C/D and Bands A/B multi-band fixtures) and `supabase/tests/01_phase1_rls_and_rbac.test.sql` (**27/27 passing** pgTAP RLS, RBAC, invitation, column-privacy, and role-escalation tests).
- **Phase 1 Edge Functions:** `send-invite-email`, `export-user-data`, and `delete-account`.
- **Phase 1 Mobile App (`apps/mobile/`):** Expo Router + React Native + TypeScript foundation implementing BandTime design tokens, band-partitioned TanStack Query keys/cache isolation, frequency-ordered instrument picker, auth/onboarding, band switcher, band creation/invites/member directory/roles/ownership transfer, and profile/privacy settings (**8/8 Vitest unit tests passing**, TypeScript strict clean).
- **CI Pipeline:** `.github/workflows/ci.yml` for automated Supabase migration/pgTAP verification and mobile TypeScript/Vitest checks.

### Security
- Hardened `guard_band_member_mutations()` against `NULL` GUC evaluation (`COALESCE(current_setting(...), false)`) and added post-update GUC resets inside trusted membership RPCs to guarantee direct client `UPDATE public.band_members` role/status escalation is always rejected with `42501`.
