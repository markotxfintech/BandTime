# BandTime — Phase 5 Plan: Rehearsal Studio Portal (`rehearsal.bandtime.app`)

> **Status:** Planned (Post-MVP Milestone — Ready for review & approval before implementation)  
> **Target Domain:** `rehearsal.bandtime.app`  
> **Architecture:** Dedicated web portal (`apps/studio-portal`, Next.js + TypeScript) sharing BandTime's existing Supabase PostgreSQL, Auth, RLS, Realtime, and Edge Functions backend.

---

## 1. Product Goal & Core User Flows

Connect BandTime's existing global `rehearsal_studios` directory directly with rehearsal studio owners so scheduling a rehearsal in BandTime mobile checks real-time room availability and prevents double-booking automatically:

1. **Studio Owner Onboarding & Claiming (`rehearsal.bandtime.app`):**
   - Studio owners sign in (email/OAuth), claim an existing `rehearsal_studios` listing (from OpenStreetMap or BandTime community) or register a new studio, and pass verification.
   - Owners configure individual **rooms** (`studio_rooms`: room name, capacity, hourly rate, currency, backline list, photos), weekly **operating hours**, minimum slot length, and turnaround buffer.
2. **Real-Time Availability in BandTime Mobile:**
   - When a Band Admin creates a rehearsal event or date/time poll in BandTime mobile and selects a verified studio room, the app displays live **Available** vs. **Booked / Blocked** time slots via `get_studio_room_availability()`.
3. **Instant Band Reservation → Owner Notification:**
   - Confirming a rehearsal (directly or via `resolve_poll()`) atomically creates a `studio_bookings` record (`booking_source = 'bandtime_app'`).
   - The studio owner's live calendar on `rehearsal.bandtime.app` immediately shows **which band reserved the slot**, the room, time range, and the booking contact (band leader's name + booking-consented phone/email).
4. **Manual Walk-In / Phone Blocks by Studio Owner:**
   - When an external band books by phone, Instagram, or in person, the studio owner creates a **Manual Block** (`booking_source = 'owner_manual'`) directly on `rehearsal.bandtime.app` (with optional customer label/notes).
   - That slot is **immediately unavailable** in BandTime mobile — no band can schedule or confirm an overlapping slot in that room.
5. **Atomic Double-Booking Prevention:**
   - PostgreSQL `btree_gist` exclusion constraint `EXCLUDE USING gist (room_id WITH =, tstzrange(start_at, end_at, '[)') WITH &&) WHERE (status IN ('pending', 'confirmed'))` makes double-booking structurally impossible even under simultaneous mobile + portal submissions.

---

## 2. Database Schema Additions (`0015`–`0016`)

### New Tables (Connecting Cleanly to Existing `public.rehearsal_studios`)
1. **`studio_owners`**
   - `id uuid PRIMARY KEY`, `studio_id uuid REFERENCES public.rehearsal_studios(id) ON DELETE CASCADE`, `user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE`, `role text CHECK (role IN ('owner', 'manager'))`, `verified_at timestamptz`, `status text CHECK (status IN ('pending', 'active', 'revoked'))`.
   - `UNIQUE (studio_id, user_id)`.
2. **`studio_rooms`**
   - `id uuid PRIMARY KEY`, `studio_id uuid REFERENCES public.rehearsal_studios(id) ON DELETE CASCADE`, `name text`, `description text`, `hourly_rate numeric(10,2)`, `currency char(3)`, `min_booking_minutes integer DEFAULT 60`, `buffer_minutes integer DEFAULT 0`, `backline_notes text`, `is_active boolean DEFAULT true`.
   - `UNIQUE (studio_id, id)` for composite cross-studio FK integrity.
3. **`studio_operating_hours`**
   - `id uuid PRIMARY KEY`, `studio_id uuid`, `day_of_week smallint CHECK (0..6)`, `open_time time`, `close_time time`, `is_closed boolean DEFAULT false`.
4. **`studio_bookings`** (requires `CREATE EXTENSION IF NOT EXISTS btree_gist;`)
   - `id uuid PRIMARY KEY`, `studio_id uuid NOT NULL`, `room_id uuid NOT NULL`, `booking_source text NOT NULL CHECK (booking_source IN ('bandtime_app', 'owner_manual'))`, `status text NOT NULL CHECK (status IN ('pending', 'confirmed', 'cancelled'))`.
   - `start_at timestamptz NOT NULL`, `end_at timestamptz NOT NULL`, `CHECK (end_at > start_at)`.
   - BandTime booking metadata (nullable for `owner_manual`): `band_id uuid REFERENCES public.bands(id) ON DELETE SET NULL`, `event_id uuid`, `booked_by_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL`, `band_name_snapshot text`, `contact_name_snapshot text`, `contact_phone_snapshot text`, `contact_email_snapshot text`.
   - Owner manual block metadata (visible ONLY to `studio_owners`): `manual_customer_name text`, `manual_notes text`.
   - **Hard zero-overlap constraint:**
     ```sql
     CONSTRAINT no_overlapping_room_bookings
       EXCLUDE USING gist (
         room_id WITH =,
         tstzrange(start_at, end_at, '[)') WITH &&
       )
       WHERE (status IN ('pending', 'confirmed'));
     ```
5. **Non-breaking link on `public.events`:**
   - Optional nullable `studio_booking_id uuid REFERENCES public.studio_bookings(id) ON DELETE SET NULL` so cancelling a band event automatically cancels the linked studio booking (respecting cancellation window) and notifies the studio owner!

---

## 3. Security & Privacy Boundaries

| Persona | What They Can See | What They Can NEVER See |
|---|---|---|
| **Studio Owner (`rehearsal.bandtime.app`)** | Own `rehearsal_studios`, `studio_rooms`, `studio_operating_hours`, and `studio_bookings` (including band name + explicitly consented booking contact snapshot for app bookings, plus own manual blocks) | Band chats, polls, setlists, equipment inventories, band member directories, or other studios' bookings |
| **Band Member / Admin (BandTime Mobile)** | Anonymous busy/free slot intervals for any active `studio_room` via `get_studio_room_availability()` + full details of their own band's bookings | Studio owner's `manual_customer_name`, `manual_notes`, or which *other* band booked another time slot |
| **Anonymous (`anon`)** | Zero direct table access | All tables default-deny |

---

## 4. Authoritative RPCs & Triggers

1. `get_studio_room_availability(p_room_id uuid, p_start_at timestamptz, p_end_at timestamptz)` — Returns anonymized busy windows (`start_at`, `end_at`, `availability_status: 'booked' | 'blocked'`) + room operating hours (never exposes who booked other slots!).
2. `book_studio_room_for_event(p_band_id uuid, p_event_id uuid, p_room_id uuid, p_start_at timestamptz, p_end_at timestamptz, p_share_contact_phone boolean DEFAULT true)` — Band Admin only; verifies operating hours, atomically inserts `studio_bookings` (GiST prevents race double-booking), links `events.studio_booking_id`, and enqueues instant notification + email to the studio owner.
3. `create_studio_manual_block(p_room_id uuid, p_start_at timestamptz, p_end_at timestamptz, p_customer_name text DEFAULT NULL, p_notes text DEFAULT NULL)` — Verified Studio Owner only; inserts `owner_manual` booking, immediately blocking that window in BandTime mobile.
4. `cancel_studio_booking(p_booking_id uuid, p_reason text DEFAULT NULL)` — Either the booking Band Admin or the Studio Owner; updates `status = 'cancelled'`, frees the GiST slot immediately, writes `audit_logs`, and notifies the other party.
5. **Event Cancel / Reschedule Hook:** Updating or cancelling a BandTime `events` row with a linked `studio_booking_id` either releases the slot or attempts atomic re-booking of the new time (failing cleanly with a conflict error if the new slot is already taken).

---

## 5. Implementation Steps & Exit Gate

| Step | Scope | Deliverable |
|---|---|---|
| **Step 5.1** | Database & GiST Engine | Migrations `0015_phase5_studio_booking.sql` & `0016_phase5_studio_rls_and_rpcs.sql` (`btree_gist`, `studio_owners`, `studio_rooms`, `studio_operating_hours`, `studio_bookings`, RLS, RPCs, owner notifications) |
| **Step 5.2** | Automated Security & Concurrency Tests | `supabase/tests/05_phase5_studio_portal.test.sql` verifying: zero double-booking (GiST rejection), owner manual block preventing band booking, band booking visible to studio owner, zero leak of manual customer names or band private data across tenants, and event cancellation freeing the room slot |
| **Step 5.3** | Web Portal (`apps/studio-portal`) | Next.js + TypeScript web app for `rehearsal.bandtime.app`: Studio claim/setup, Room & Hours Manager, Live Day/Week Booking Calendar (Realtime updates), 1-click Manual Block modal, Booking Detail drawer (Band name, contact, cancel) |
| **Step 5.4** | BandTime Mobile Integration | Enhance `app/studios/index.tsx` & `app/event/new.tsx` with live room availability slots, `Book room` flow, and linked booking status badge on `app/event/[id].tsx` |
| **Step 5.5** | Deployment & DNS | Deploy `apps/studio-portal` to `rehearsal.bandtime.app` (Vercel/Cloudflare), wire Resend/SMTP booking confirmation emails, run full regression suite (`01`–`05` pgTAP + mobile Vitest + portal tests) |
