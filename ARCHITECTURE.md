# BandTime — System Architecture (`ARCHITECTURE.md`)

> **Version:** 1.0 (Pre-Implementation Review)  
> **Scope:** Phases 1–4 (MVP). Post-MVP (Phase 5) features are intentionally excluded from runtime code while keeping schema boundaries cleanly extensible.  
> **Related Docs:** [`bandtime_prd_v1_0.md`](./bandtime_prd_v1_0.md), [`PRD_ANALYSIS.md`](./PRD_ANALYSIS.md), [`DATABASE_SCHEMA.md`](./DATABASE_SCHEMA.md), [`DEVELOPMENT_PLAN.md`](./DEVELOPMENT_PLAN.md)

---

## 1. Architectural Principles

1. **Multi-Band First, Zero Cross-Band Leakage:** One musician account can belong to $N$ independent band workspaces. Every band-scoped entity carries direct or composite `band_id` ownership. Cross-band reads, foreign-key references, Realtime events, file access, and conflict details are denied at the database layer unless explicitly authorized.
2. **Database as the Security & Invariant Boundary:** Client code is untrusted. Every read/write enforces PostgreSQL Row-Level Security (RLS), `CHECK` constraints, composite foreign keys, and `SECURITY DEFINER` transactional RPCs for multi-step mutations (poll resolution, ownership transfer, invitation acceptance, material event edits).
3. **Strict Column-Level Privacy:** Private user contact fields (`address`, `phone`, `email`) and private personal equipment details (`purchase_price`, `estimated_value`, `serial_number`, `invoice/warranty`) are stored in segregated 1:1 tables inaccessible to other users directly. Controlled read RPCs/views apply `user_privacy_settings` and `equipment_band_access` flags server-side.
4. **Deterministic, Idempotent State Transitions:** Poll resolution, RSVP resets, invitation acceptance, reminder scheduling, and push delivery all use row locks (`FOR UPDATE` / `SKIP LOCKED`) and idempotency keys so retries or concurrent taps never duplicate events, memberships, or alerts.
5. **Read-Offline, Write-Online (MVP):** Calendar views and event details are cached locally in encrypted storage partitioned by `(user_id, band_id)` for fast offline reading. Voting, RSVPs, chat, and mutations require connectivity in MVP. Revoked band caches are purged immediately.

---

## 2. Tech Stack Validation

The PRD §12 proposed stack is **validated and approved** with the following concrete target versions, companions, and deployment prerequisites (verified as of late 2026):

| Layer | Technology | Target Version / Tool | Validation & Notes |
|---|---|---|---|
| **Mobile Framework** | React Native + Expo | **Expo SDK 58** (RN 0.88, React 19.3) | Managed workflow with Continuous Native Generation (CNG / `expo prebuild`) for Apple Sign-In, Google Sign-In, push notifications, and encrypted local storage. Portrait-locked iOS & Android. |
| **Language** | TypeScript | **TypeScript 5.x** (`strict: true`) | Shared generated Supabase database types (`supabase gen types typescript`) eliminate schema drift between SQL and UI. |
| **Navigation** | Expo Router | **Expo Router (SDK 58 aligned)** | File-based typed routing + native tabs + deep-link support (`bandtime://` & Universal/App Links) with auth & active-membership guards. |
| **Backend & DB** | Supabase (PostgreSQL 15/16) | **Supabase CLI + Local Docker**, `@supabase/supabase-js` `^2.120` | Auth (email, Google, Apple), PostgreSQL + RLS, Storage (private buckets), Realtime, Edge Functions (Deno), `pg_cron`, and `pg_net`. |
| **Server State & Cache** | TanStack Query | `@tanstack/react-query` `^5.108` + persister | Normalized query keys `['user', uid, 'band', bandId, resource]` enable surgical per-band invalidation and immediate cache purge on revocation. |
| **Local & Offline Storage** | `expo-secure-store` + `expo-sqlite` | Expo SDK 58 built-in modules | Auth session tokens stored in `expo-secure-store` (iOS Keychain / Android Keystore). Offline query cache & downloaded metadata stored in SQLite (or encrypted MMKV) keyed by user/band. |
| **Forms & Validation** | React Hook Form + Zod | `react-hook-form` `^7.92`, `zod` `^4.6` | Client-side UX validation mirrors server-side SQL `CHECK` constraints and Edge Function Zod schemas. |
| **Push Notifications** | Expo Push Service + `expo-notifications` | Expo SDK 58 + Edge Function dispatcher | Handles APNs (iOS) and FCM v1 (Android) uniformly without custom APNs/FCM HTTP2 maintenance in MVP. |
| **i18n & Formatting** | `i18next` + `react-i18next` + `Intl` / `date-fns-tz` | English (`en`) locale in MVP | Translation-ready string externalization from Day 1; supports 12/24h, locale dates, kg/lb, and ISO currencies (`Intl.NumberFormat`). |
| **Testing** | pgTAP + Vitest + Jest/RNTL + Maestro (optional E2E) | `supabase test db` (pgTAP) + Vitest | Mandatory automated DB/RLS security test suite runs against local Supabase Docker before every merge. |
| **CI/CD & Hosting** | GitHub Actions + EAS Build / Submit | GitHub + Expo EAS + Supabase Cloud | Automated migration lint, pgTAP RLS tests, TypeScript checks, unit tests, and staged deployments (`local` → `staging` → `prod`). |

### Cost & Deployment Prerequisites (Before Staging/Production)
1. **Apple Developer Program (\$99/yr):** Required for Sign in with Apple, APNs Push Key (`.p8`), TestFlight, and Universal Links.
2. **Google Play Console (\$25 one-time) + Firebase Project:** Required for Android FCM v1 push credentials (`google-services.json`) and Google OAuth Client IDs.
3. **Supabase Pro Plan (recommended for Staging/Prod):** Free tier pauses after inactivity and caps auth emails tightly; Pro provides daily PITR backups, higher `pg_cron`/Edge Function limits, and custom SMTP reliability.
4. **Custom SMTP Provider (e.g., Resend or Postmark):** Required by Supabase Auth for production verification, password reset, and band invitation emails (Supabase built-in SMTP is rate-limited to dev volumes).
5. **Expo EAS:** Free tier is sufficient for early development builds; paid tier if CI build volume grows.

---

## 3. High-Level System Architecture

```mermaid
flowchart TB
    subgraph Mobile["BandTime Mobile App (Expo RN + TypeScript)"]
        UI["Expo Router Tabs & Screens\n(Home | Calendar | Polls | Messages | More)"]
        TQ["TanStack Query\n(Band-Scoped Cache Keys)"]
        Offline["Encrypted Offline Store\n(Calendar + Event Details)"]
        AuthStore["SecureStore\n(Supabase JWT & Refresh Token)"]
        RTClient["Supabase Realtime Client\n(User Channel + Active Band Channel)"]
    end

    subgraph Supabase["Supabase Platform"]
        Auth["Supabase Auth\n(Email, Google, Apple)"]
        PostgREST["PostgREST API\n(RLS Enforced)"]
        RPC["PostgreSQL SECURITY DEFINER RPCs\n(Poll Engine, Conflicts, Invites, Ownership)"]
        PG[("PostgreSQL 16\nRLS + Triggers + Audit Logs")]
        RT["Supabase Realtime\n(RLS-Filtered Changes + Private Broadcast)"]
        Storage["Supabase Storage\n(Private Buckets + RLS)"]
        Cron["pg_cron Scheduler\n(Reminders, Deadlines, Event Completion)"]
        Edge["Supabase Edge Functions (Deno)\n(Push Dispatcher, Email Invites, Data Export/Delete)"]
    end

    subgraph External["External Services"]
        ExpoPush["Expo Push Service\n(APNs / FCM v1)"]
        SMTP["Custom SMTP\n(Resend / Postmark)"]
    end

    UI --> TQ
    TQ <--> Offline
    TQ --> PostgREST
    TQ --> RPC
    UI --> Auth
    Auth <--> AuthStore
    RTClient <--> RT
    UI --> Storage

    PostgREST --> PG
    RPC --> PG
    RT --> PG
    Storage --> PG
    Cron --> PG
    Cron --> Edge
    Edge --> PG
    Edge --> ExpoPush
    Edge --> SMTP
    Auth --> SMTP
```

---

## 4. Multi-Tenant Isolation & Data Ownership Model

BandTime has **three distinct data ownership domains** that must never bleed into one another:

```mermaid
flowchart LR
    subgraph UserDomain["1. Personal Domain (Owned by user_id)"]
        P1["profiles & user_preferences"]
        P2["user_private_contacts & user_privacy_settings"]
        P3["personal_events (private busy periods)"]
        P4["equipment (ownership_type = 'personal')"]
        P5["equipment_private_details (personal)"]
        P6["user_conflicts & notifications & device_tokens"]
    end

    subgraph Bridge["Controlled Sharing Bridges"]
        B1["band_members (active membership + role)"]
        B2["equipment_band_access (explicit, revocable)"]
        B3["share_cross_band_conflict_indicator (opt-in boolean)"]
    end

    subgraph BandDomain["2. Band Workspace Domain (Owned by band_id)"]
        W1["bands & band_invitations"]
        W2["events, event_participants, event_proposals"]
        W3["polls, poll_options, poll_participants, poll_votes"]
        W4["conversations, messages, message_reactions"]
        W5["songs, song_suggestions, setlists, setlist_items"]
        W6["equipment (ownership_type = 'band')"]
    end

    UserDomain -- "Scoped per band via B1" --> BandDomain
    P4 -- "Explicit sharing via B2" --> BandDomain
    UserDomain -. "Zero details; boolean/count ONLY if B3 = true" .-> BandDomain
```

### Tenant Isolation Rules
1. **Strict Active Band Context in Client (AC-03):**
   - The client persists `activeBandId` per user in local storage.
   - All band-workspace TanStack Query hooks include `activeBandId` in their query keys and `.eq('band_id', activeBandId)` filters.
   - Switching bands immediately unsubscribes from the previous band's Realtime channel and subscribes to the new band's channel.
2. **Backend Never Trusts Client `band_id`:**
   - Every table enforces RLS policies checking `public.is_band_member(band_id)` (which verifies `status = 'active'` for `auth.uid()`).
   - Cross-band foreign keys are structurally impossible due to **composite unique/foreign keys** `(band_id, entity_id)` plus `BEFORE INSERT/UPDATE` integrity triggers (AC-13).
3. **Cross-Band Privacy Firewall (AC-26):**
   - Band A's Admin/Owner can **never** query `band_members`, `events`, `polls`, `messages`, `personal_events`, or `user_conflicts` belonging to Band B or another user.
   - When computing scheduling poll rankings for Band A, the `SECURITY DEFINER` function `get_poll_recommendations(p_poll_id)` checks cross-band/personal overlaps for each participant **exclusively** inside PostgreSQL:
     - If a participant has `share_cross_band_conflict_indicator = true`, the function increments `known_permitted_conflict_count` and sets `has_permitted_conflict = true` (zero band names, titles, locations, or timestamps exposed).
     - If `false` (default), their cross-band/personal conflicts are **completely hidden** from Band A's count and from Band A's Admin (contributes `0`), while the affected user still receives their own private conflict details via `get_my_conflicts()` (which enforces `user_id = auth.uid()`).
4. **Immediate Revocation Semantics (AC-16, AC-20):**
   - Updating `band_members.status` from `'active'` to `'left'` or `'removed'` immediately invalidates every RLS check for that user on that band (no JWT claim lag, because RLS reads live indexed `band_members` rows rather than stale JWT claims!).
   - A trigger publishes a lightweight `membership_revoked` event on the user's private channel `user:{user_id}` so active mobile clients purge Band B's cached data instantly.

---

## 5. RLS & Server-Side Authorization Strategy

### 5.1 Helper Functions (Performance + Readability)
All RLS policies rely on a small set of `SECURITY DEFINER STABLE` functions with `SET search_path = public, pg_temp` (preventing search_path hijacking and avoiding recursive RLS evaluation on `band_members`):

- `public.is_band_member(p_band_id uuid) -> boolean`: true iff `band_members` has `(band_id = p_band_id, user_id = auth.uid(), status = 'active')`.
- `public.is_band_admin(p_band_id uuid) -> boolean`: true iff active member with `role IN ('owner', 'admin')`.
- `public.is_band_owner(p_band_id uuid) -> boolean`: true iff active member with `role = 'owner'`.
- `public.can_access_conversation(p_conversation_id uuid) -> boolean`: checks band membership; for `event_discussion`, verifies user is either `is_band_admin(band_id)` OR an `event_participants` row exists for `(event_id, auth.uid())`.
- `public.can_access_equipment(p_equipment_id uuid) -> boolean`: checks personal ownership, band membership (for band-owned gear), or active `equipment_band_access` row for a band where user is an active member.

> **PostgreSQL RLS Optimization Note:** Policies invoke helpers as `(SELECT public.is_band_member(band_id))` and `(SELECT auth.uid())` so the PostgreSQL planner caches per-statement initPlan results where possible, backed by a partial covering index `band_members (user_id, band_id, role) WHERE status = 'active'`.

### 5.2 Role-Based Permission Matrix (Per Band)

| Capability / Resource | Non-Member | Member | Admin | Owner | Enforcement Layer |
|---|:---:|:---:|:---:|:---:|---|
| View band workspace data | ✗ | ✓ | ✓ | ✓ | RLS `is_band_member()` |
| Edit band profile & settings | ✗ | ✗ | ✓ | ✓ | RLS `is_band_admin()` |
| Delete band | ✗ | ✗ | ✗ | ✓ | RPC `delete_band()` + RLS `is_band_owner()` |
| Assign / revoke Admin role | ✗ | ✗ | ✗ | ✓ | RPC `update_member_role()` + Trigger |
| Transfer ownership | ✗ | ✗ | ✗ | ✓ | RPC `transfer_band_ownership()` |
| Invite members / resend / revoke invites | ✗ | ✗ | ✓ | ✓ | RLS `is_band_admin()` + RPC |
| Remove ordinary Member (AC-04) | ✗ | ✗ | ✓ | ✓ | RPC `remove_band_member()` |
| Remove Admin | ✗ | ✗ | ✗ | ✓ | RPC `remove_band_member()` |
| Leave band (AC-20, AC-21) | — | ✓ | ✓ | ✗* | RPC `leave_band()` (*must transfer/delete first) |
| View bandmate private contact fields | ✗ | Privacy-gated | Privacy-gated | Privacy-gated | RPC `get_band_member_directory()` |
| View Draft events | ✗ | ✗ | ✓ | ✓ | RLS (`status != 'draft' OR is_band_admin()`) |
| Create / edit / confirm / cancel events | ✗ | ✗ | ✓ | ✓ | RLS + RPCs (`confirm_event`, `cancel_event`, `update_event`) |
| Propose event dates | ✗ | ✓ | ✓ | ✓ | RLS on `event_proposals` |
| RSVP to invited event | ✗ | ✓ (own) | ✓ (own) | ✓ (own) | RLS + RPC `set_event_rsvp()` |
| Create / edit / publish / close / cancel / resolve polls | ✗ | ✗ | ✓ | ✓ | RLS + RPC `resolve_poll()` |
| Vote on open poll before deadline | ✗ | ✓ (invited) | ✓ (invited) | ✓ (invited) | RLS + RPC `submit_poll_vote()` |
| View poll votes when `results_visibility != 'live'` | ✗ | Gated | Progress / Post-close | Progress / Post-close | RLS + RPC `get_poll_recommendations()` |
| Manage own personal calendar & conflicts | Self only | Self only | Self only | Self only | RLS (`user_id = auth.uid()`) |
| Post in General Chat / Event Discussion | ✗ | ✓ | ✓ | ✓ | RLS `can_access_conversation()` |
| Post in Announcements | ✗ | ✗ | ✓ | ✓ | RLS (`type != 'announcements' OR is_band_admin()`) |
| Post in System Messages | ✗ | ✗ | ✗ | ✗ | Server triggers/RPCs only (`SECURITY DEFINER`) |
| Edit / soft-delete own messages | ✗ | ✓ | ✓ | ✓ | RLS (`sender_id = auth.uid()`) |
| Pin / moderate others' messages | ✗ | ✗ | ✓ | ✓ | RPC + RLS `is_band_admin()` |
| Manage own personal equipment & sharing | Self only | Self only | Self only | Self only | RLS (`owner_user_id = auth.uid()`) |
| Manage band-owned equipment | ✗ | ✗ | ✓ | ✓ | RLS `is_band_admin()` |
| Toggle `is_packed` on assigned event equipment | ✗ | Responsible only | ✓ | ✓ | RLS (`responsible_user_id = auth.uid() OR is_band_admin()`) |
| Manage songs & setlists | ✗ | ✗ | ✓ | ✓ | RLS `is_band_admin()` |
| Suggest songs | ✗ | ✓ | ✓ | ✓ | RLS on `song_suggestions` |

### 5.3 Private Storage & File Access Strategy
- **Zero Public Buckets:** Every Supabase Storage bucket has `public = false`:
  1. `avatars` — path `{user_id}/{file_id}.{ext}`. Readable by self and users sharing an active band with `{user_id}`.
  2. `band-assets` — path `{band_id}/{asset_type}/{file_id}.{ext}`. Readable by active band members; writable by Band Admins/Owner.
  3. `band-attachments` — path `{band_id}/{entity_type}/{entity_id}/{file_id}.{ext}`. Readable by active band members (for `event_discussion` attachments, restricted to event participants + Admins); writable per entity rules.
  4. `equipment-files` — path:
     - Band-owned: `band/{band_id}/{equipment_id}/{visibility}/{file_id}.{ext}` (`shared` = all band members; `private` = Band Admins/Owner only).
     - Personal: `personal/{user_id}/{equipment_id}/{visibility}/{file_id}.{ext}` (`shared` = owner + active members of bands with active `equipment_band_access`; `private` [invoices/warranties] = owner ONLY unless `share_invoices = true`).
- **Signed URLs:** Client requests short-lived signed URLs (TTL = 10 minutes) via Supabase Storage API, which re-evaluates `storage.objects` RLS on every request. No signed URL is ever persisted to the database.
- **Upload Validation:** Enforce max file size (10 MB) and strict MIME allowlist (JPEG/PNG/WebP, PDF, plain text, audio MP3/M4A/WAV) on storage buckets and in `attachments` metadata checks.

### 5.4 Realtime Security Strategy
- **Table Subscriptions (`postgres_changes`):** Enabled strictly on tables with direct `band_id` or `user_id` columns and fast RLS (`messages`, `message_reactions`, `notifications`, `events`, `polls`, `poll_options`). Supabase Realtime evaluates each subscriber's RLS before dispatching any row.
- **Zero Private Field Exposure:** Tables containing private contacts (`user_private_contacts`), private equipment financials (`equipment_private_details`), or private personal events (`personal_events`) are **never** broadcast on band channels.
- **User Control Channel (`private` Broadcast `user:{auth.uid()}`):** Authorized via `realtime.messages` RLS checking `topic = 'user:' || auth.uid()::text`. Database triggers call `realtime.send()` to notify clients immediately on `membership_revoked`, `role_changed`, or `conflict_updated`.

---

## 6. Core Domain Engines

### 6.1 Poll Recommendation & Transactional Resolution Engine (Phase 2)
All poll ranking math lives in a single authoritative PostgreSQL function `get_poll_recommendations(p_poll_id uuid)` (no divergent client-side math):
1. **Authorization & Visibility Gate:** Verifies caller is an active member of the poll's band (or Admin). Enforces `results_visibility` (`live`, `after_vote`, `after_close`) before returning per-user votes or scores.
2. **Metrics per Option (Availability Mode):**
   - `available_count`: count of active `poll_participants` voting `preferred (3)` or `available (2)`.
   - `maybe_count`: count voting `maybe (1)`.
   - `unavailable_count`: count voting `unavailable (0)`.
   - `pending_count`: count of active `poll_participants` with no vote (`null`) on this option.
   - `score`: `COALESCE(SUM(weight), 0)` where `preferred=3, available=2, maybe=1, unavailable=0`.
   - `is_eligible`: `available_count >= COALESCE(poll.min_attendance, 1)` **AND** every active participant with `is_required = true` has voted `preferred` or `available` (missing required votes fail eligibility).
   - `known_permitted_conflict_count`: count of distinct active participants on this option who (a) enabled `user_privacy_settings.share_cross_band_conflict_indicator = true`, (b) did not vote `unavailable`, and (c) have a confirmed band event or private busy event overlapping `[option.start_at, option.end_at)`.
3. **Deterministic Ranking & Labels:**
   - Ordered by: `is_eligible DESC, available_count DESC, score DESC, known_permitted_conflict_count ASC, pending_count ASC, sort_order ASC, id ASC`.
   - `is_preliminary`: `true` if `pending_count > 0` for any option in the poll.
   - `is_tied`: `true` if another option shares identical `(is_eligible, available_count, score, known_permitted_conflict_count, pending_count)`.
   - `has_eligible_option`: `bool_or(is_eligible)`. If `false`, UI clearly shows "No fully suitable option" alongside the closest option and its `unmet_requirements` payload (never presenting scores as probabilities).
4. **Transactional Idempotent Resolution (`resolve_poll`):**
   - Locks `polls` row with `SELECT ... FOR UPDATE`.
   - Rejects non-Admin callers or `cancelled` polls.
   - If already `resolved` with the same `p_option_id` (or matching `p_idempotency_key`), returns existing result cleanly without creating duplicate events (AC-22).
   - If resolving a scheduling poll (`date_time` / `event_option`), creates (or updates `linked_event_id`) the single `events` row (`UNIQUE (source_poll_id)`), sets `status = 'confirmed'`, populates `event_participants`, schedules default reminders (24h, 2h), recalculates conflicts for all participants, marks poll `resolved`, writes `audit_logs`, and enqueues notifications — all in **one ACID transaction**.

### 6.2 Cross-Band Calendar & Conflict Detection Engine (Phase 2)
Triggered synchronously inside RPCs/triggers whenever a user's schedule changes (event confirm/edit/cancel, RSVP change, poll publish/vote/resolve, personal event create/edit/delete, membership removal):
1. **Calendar Item Union (Per User):**
   - **Confirmed band events** (`status = 'confirmed'`, active band membership, RSVP != `'not_going'`, `end_at > now()`) → tier `confirmed`.
   - **Private personal events** (`is_busy = true`, `end_at > now()`) → tier `private_busy`.
   - **Tentative band events** (`status = 'tentative'`, active membership, RSVP != `'not_going'`, `end_at > now()`) → tier `proposed`.
   - **Open scheduling poll options** (`poll.status = 'open'`, `deadline_at IS NULL OR deadline_at > now()`, active `poll_participants`, user vote IS NULL OR vote != `'unavailable'`, `option.end_at > now()`) → tier `proposed`.
2. **Pairwise Rules:**
   - Never compare two options from the **same** `poll_id` against each other.
   - **Overlap:** `A.start_at < B.end_at AND A.end_at > B.start_at` (strict inequalities; adjacent intervals never overlap, AC-25).
   - **Severity:**
     - `high`: `(confirmed | private_busy)` vs `(confirmed | private_busy)`
     - `medium`: `(confirmed | private_busy)` vs `proposed`
     - `low`: `proposed` vs `proposed`
   - **Optional Travel/Prep Buffer:** If `user_preferences.travel_buffer_minutes > 0`, and non-overlapping `(confirmed | private_busy)` items have gap `< travel_buffer_minutes`, record a `medium` conflict of kind `travel_buffer` (AC-25).
3. **Deduplication & Diff Notification:**
   - Persist active conflicts in `user_conflicts` keyed by canonical ordered pair `(user_id, item_a_type, item_a_id, item_b_type, item_b_id)` + `conflict_fingerprint` (hash of start/end instants + severity + kind).
   - Delete conflicts no longer active (e.g., when an event is cancelled, AC-19).
   - Emit a High-priority notification to `user_id` **only** when a conflict row is newly inserted or escalates in severity (e.g., `medium` → `high`), never re-notifying for an unchanged conflict.

### 6.3 Notification Outbox, Reminders & Scheduled Jobs (Phase 3)
To guarantee **idempotent, zero-obsolete, reliable delivery**:
1. **Transactional Outbox (`notifications` + `notification_deliveries`):**
   - Domain RPCs and triggers insert rows into `notifications` (powers the in-app Notification Centre immediately) with a deterministic `dedup_key` (e.g., `event_confirm:{event_id}:v{version}:{user_id}`).
   - A trigger/outbox entry schedules push delivery if user preferences allow (checking per-band mute, quiet/category prefs, and critical-notification override).
2. **Event Reminders (`event_reminders`):**
   - Confirming an event auto-creates default reminders (`1440` min = 24h, `120` min = 2h) plus any custom offsets, tagged with `event_version`.
   - Editing `start_at` atomically cancels prior `scheduled` reminders and inserts fresh reminders for `event_version + 1` (skipping reminders already in the past).
   - Cancelling an event atomically updates all `scheduled` reminders to `cancelled` (AC-19).
3. **`pg_cron` Scheduled Jobs (running every 1 minute):**
   - `process-due-reminders`: Claims due `event_reminders` (`scheduled_for <= now() AND status = 'scheduled'`) via `FOR UPDATE SKIP LOCKED`, re-verifies `events.status = 'confirmed'` and active participant membership (`rsvp != 'not_going'`), inserts in-app `notifications`, and marks reminder `sent`.
   - `close-expired-polls`: Transitions `polls` where `status = 'open' AND deadline_at <= now()` to `closed` and sends poll-closed notifications.
   - `send-poll-deadline-reminders`: Sends a single reminder (deduped via `dedup_key`) to non-responders 24h (or 2h for short polls) before `deadline_at`.
   - `complete-past-events`: Marks `events` with `status = 'confirmed' AND end_at < now()` as `completed`.
   - `dispatch-push-batch`: Invokes Edge Function `dispatch-push` (via `pg_net` with internal Vault secret) to claim pending `notification_deliveries`, batch up to 100 per Expo Push API call, store Expo ticket IDs, and handle retries/invalid tokens.
   - `flush-debounced-setlist-alerts`: Coalesces setlist updates linked to upcoming events over a 3-minute window before notifying relevant members (AC-17).

---

## 7. Offline, Caching & Sync Strategy

PRD §12 requires: *"cached calendar and event details for offline reading, reconnect/refresh, loading/error/retry/empty states, pagination ... Voting and messaging need internet in MVP. Mark cached data as stale and clear protected cache when membership is revoked or user logs out."*

### 7.1 Cache Partitioning & Persistence
- **TanStack Query v5** is configured with `@tanstack/query-async-storage-persister` backed by a local encrypted SQLite table (`offline_query_cache`) whose encryption key is stored in `expo-secure-store`.
- **Selective Persistence Allowlist:** Only offline-readable queries are persisted to disk:
  - `['user', uid, 'calendar', ...]` (unified personal calendar & personal events)
  - `['user', uid, 'band', bandId, 'events', ...]` (band event list & event details, including linked setlist summary)
  - `['user', uid, 'bands']` (active band list & switcher metadata)
  - `['user', uid, 'profile']` (own profile & preferences)
- **Excluded from Disk Persistence:** Private chat history, raw signed file URLs, and other users' contact directories remain memory-only (cleared on app kill / background lock if needed) to minimize sensitive local data footprint.

### 7.2 Staleness, Reconnect & Mutation Gating
- **Connectivity Monitor (`@react-native-community/netinfo`):**
  - When offline, TanStack Query serves persisted cache immediately and displays a non-intrusive **"Offline — showing cached data (last synced HH:MM)"** banner on Calendar and Event Detail screens.
  - Mutations requiring network (voting, RSVP, messaging, poll/event edits, invitations) check online state and disable/show a clear offline notice instead of silently queueing conflicting writes in MVP.
  - On reconnect (`onlineManager` + `AppState` foreground focus), TanStack Query marks persisted queries stale and triggers background revalidation, plus re-subscribes Realtime channels with catch-up pagination (`created_at > lastSeenMessageAt`).

### 7.3 Revocation & Logout Cache Purge (Security Critical)
| Event | Required Client Action |
|---|---|
| **User switches active band** | Update `activeBandId`; unsubscribe old band Realtime channel; subscribe new band channel; do **not** mix caches (keys include `bandId`). |
| **User leaves or is removed from Band X** | Immediately unsubscribe Band X channel; `queryClient.removeQueries({ queryKey: ['user', uid, 'band', bandXId] })`; delete Band X rows from local encrypted SQLite store; invalidate unified calendar queries; redirect if currently viewing Band X. |
| **User logs out / deletes account** | `supabase.auth.signOut()`; disconnect all Realtime channels; `queryClient.clear()`; wipe entire local encrypted SQLite cache & downloaded temporary files; clear `expo-secure-store` tokens & unregister current `device_token`. |

---

## 8. Cross-Cutting Standards & Repository Layout

### 8.1 Planned Monorepo / Workspace Layout (Do Not Initialize Yet)
```text
bandtime/
├── bandtime_prd_v1_0.md          # Immutable PRD v1.0 baseline
├── PRD_ANALYSIS.md               # Gap/contradiction/edge-case analysis
├── ARCHITECTURE.md               # System & security architecture
├── DATABASE_SCHEMA.md            # Complete Phase 1–4 PostgreSQL specification
├── DEVELOPMENT_PLAN.md           # Dependency-ordered delivery plan
├── BUSINESS_RULES.md             # (Created before Phase 2) Formal rule catalog
├── DESIGN_SYSTEM.md              # (Created before Phase 1 UI) Tokens, a11y, light/dark
├── ACCEPTANCE_CRITERIA.md        # (Created in Phase 1) AC-01..AC-26 traceability matrix
├── CHANGELOG.md                  # Release & migration history
├── supabase/
│   ├── config.toml               # Local Supabase stack config
│   ├── migrations/               # Timestamped forward-only SQL migrations
│   ├── seed.sql                  # Representative multi-band dev fixtures (Users A, B, C)
│   ├── functions/                # Deno Edge Functions (dispatch-push, send-invite-email, export-user-data, delete-account)
│   └── tests/                    # pgTAP database, constraint, RPC & RLS security tests
└── apps/mobile/                  # (Initialized in Phase 1 Step 1.3 after approval)
    ├── app/                      # Expo Router screens ((auth), (tabs), modals)
    ├── src/
    │   ├── api/                  # Typed Supabase queries, RPC wrappers, Realtime hooks
    │   ├── components/           # Accessible design-system primitives
    │   ├── features/             # Domain modules (auth, bands, events, polls, calendar, chat, equipment, repertoire)
    │   ├── hooks/                # Connectivity, band switcher, deep-link guards
    │   ├── i18n/                 # Translation bundles (en.json) & locale formatters
    │   ├── lib/                  # Supabase client, encrypted offline cache, Zod schemas
    │   └── types/                # Generated Supabase DB types + domain types
    └── __tests__/                # Unit & component tests (Vitest / RNTL)
```

### 8.2 Security, Privacy & Compliance Checklist
- **No Service-Role Secrets in Client:** Only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` (publishable key) ship in the mobile bundle. `SUPABASE_SERVICE_ROLE_KEY` lives exclusively in Supabase Edge Function secrets.
- **Rate Limiting:** Supabase Auth built-in rate limits + Edge Function / DB rate limits on invitation creation, generic link acceptance attempts, and message bursts.
- **Audit Trail (`audit_logs`):** Immutable append-only log recording ownership transfers, role changes, member removals, band deletion, poll resolutions, event cancellations/material edits, equipment sharing revocations, and message moderation.
- **Personal Data Export & Deletion (§12):**
  - `export-user-data` Edge Function compiles a user's own profile, private contacts, memberships, personal events, personal equipment, messages authored, votes, and RSVPs into a downloadable JSON archive (never including other users' private data).
  - `delete-account` Edge Function verifies the user owns zero active bands, anonymizes historical references, removes PII + private storage objects, revokes device tokens, and deletes the `auth.users` record.
- **Accessibility & UX Foundations (§12):** WCAG AA contrast in light & dark themes, Dynamic Type / font scaling, screen-reader labels (`accessibilityRole`, `accessibilityLabel`), 12/24h & locale date formatting, `kg`/`lb` display conversion (stored canonically in `kg` and `cm`), and consistent loading / error / retry / empty states across every screen.
