# BandTime — Formal Business Rules Catalog (`BUSINESS_RULES.md`)

> Authoritative specification for Phase 2 scheduling, poll recommendations, RSVP resets, and cross-band conflict detection. Every formula below is enforced server-side in PostgreSQL (`20261204000500`–`20261204000800`) and covered by automated pgTAP tests (`supabase/tests/02_phase2_polls_events_conflicts.test.sql`).

---

## 1. Event Lifecycle & Material Change Rules (`AC-14`, `AC-19`)

1. **Draft visibility:** `draft` events are readable only by Band Owner / Admins. Once `tentative`, `confirmed`, `completed`, or `cancelled`, active band members can read them.
2. **Terminal immutability:** Once `status IN ('completed', 'cancelled')`, `start_at`, `end_at`, and `status` cannot be mutated.
3. **Material change definition (`AC-14`):** Updating a `confirmed` event while keeping `status = 'confirmed'` is material if any of the following change:
   - `start_at`
   - `end_at`
   - `time_zone`
   - `location_name`
   - `location_address`
4. **Material change effects (atomic):**
   - `events.event_version` increments by `+1`.
   - All `event_participants` for that event reset to `rsvp_status = 'no_response'`, `rsvp_note = NULL`, `rsvp_reset_at = now()`.
   - If `start_at` changed, all `scheduled` `event_reminders` are marked `cancelled` and fresh default reminders (`24h = 1440 min`, `2h = 120 min`) are scheduled for the new `event_version` (skipping reminders already in the past).
   - `user_conflicts` is recalculated for every participant.
   - An immutable `audit_logs` record (`event.material_change`) is written.
5. **Cancellation effects (`AC-19`):**
   - All `scheduled` `event_reminders` for that event transition to `cancelled`.
   - `user_conflicts` is recalculated for every participant, removing any conflicts caused by the cancelled event.
   - An immutable `audit_logs` record (`event.cancelled`) is written.
6. **RSVP & optional explanation note:**
   - Only active invited participants can set their own RSVP via `set_event_rsvp(p_event_id, p_rsvp_status, p_rsvp_note)`.
   - When selecting `not_going`, `rsvp_note` (up to 500 chars) may explain the reason. Switching away from `not_going` clears `rsvp_note` unless an explicit note is passed.
   - Setting RSVP to `not_going` immediately excludes the event from the caller's active conflict set.

---

## 2. Structured Poll Rules & Recommendation Engine (`AC-05`–`AC-10`, `AC-22`, `AC-23`)

### 2.1 Publishing & Voting Constraints
- **Publishing (`AC-05`):** Only Band Owner/Admins can publish a `draft` poll via `publish_poll()`. Requires ≥ 2 options; scheduling polls (`date_time`, `event_option`) additionally require `start_at IS NOT NULL AND end_at IS NOT NULL AND end_at > start_at` on every option. Snapshots `poll_participants` (marking `is_required` / `was_required`) and transitions `draft → open`.
- **Deadline & state guard (`AC-23`):** `poll_votes` inserts/updates are rejected server-side whenever `polls.status <> 'open'` OR `(polls.deadline_at IS NOT NULL AND now() >= polls.deadline_at)`.
- **Vote changes (`AC-06`, `AC-07`):** Each active participant casts at most one vote per option (`UNIQUE (option_id, participant_id)`). Updating a vote before deadline is permitted when `allow_vote_changes = true` and rejected when `false`. In `single_choice` polls, selecting a new option atomically replaces any prior vote in that poll.

### 2.2 Availability Weights & Eligibility (`AC-08`)
| Availability Response | Weight | Counts Toward `available_count`? | Satisfies Required Member? |
|---|---:|---|---|
| `preferred` | `3` | Yes | Yes |
| `available` | `2` | Yes | Yes |
| `maybe` | `1` | No | **No** |
| `unavailable` | `0` | No | **No** |
| `NULL` (pending) | `0` | No | **No** |

- **Eligibility formula (availability polls):**
  `is_eligible = (available_count >= COALESCE(poll.min_attendance, 1)) AND (every active participant with is_required = true voted 'preferred' or 'available')`.
- **Unmet requirements payload:** When `is_eligible = false`, `unmet_requirements` explicitly enumerates every failing condition (e.g., `Minimum attendance not met (have X, need Y)`, `Required participant unavailable or pending: <count>`).
- **Preliminary flag (`AC-09`):** `is_preliminary = true` whenever at least one active participant has `pending_count > 0` on any option of the poll.

### 2.3 Deterministic Ranking & Tie Detection
Options are ordered by:
1. `is_eligible DESC`
2. `available_count DESC`
3. `score DESC` (`COALESCE(SUM(weight), 0)`)
4. `known_permitted_conflict_count ASC`
5. `pending_count ASC`
6. `sort_order ASC`
7. `option_id ASC`

Two options share `is_tied = true` when they have identical `(is_eligible, available_count, score, known_permitted_conflict_count, pending_count)`.

### 2.4 Results Visibility Enforcement
- `live`: Active band members see live metrics & votes.
- `after_vote`: Active band members see metrics & votes only after submitting at least one vote in the poll, or after poll closes/resolves.
- `after_close`: Direct `SELECT` on other users' `poll_votes` is blocked by RLS while `status = 'open'`; `get_poll_recommendations()` returns `results_hidden = true` with `NULL` counts/scores until `status IN ('closed', 'resolved')`.

### 2.5 Transactional Idempotent Resolution (`AC-10`, `AC-22`)
- `resolve_poll(p_poll_id, p_option_id, p_idempotency_key, p_override_ineligible)` locks `polls` with `FOR UPDATE`.
- Calling `resolve_poll` again with the same `p_idempotency_key` or same `p_option_id` after resolution returns `(already_resolved = true, resolved_event_id)` without creating a duplicate event (reinforced by `UNIQUE INDEX uq_events_source_poll`).
- Resolving an ineligible option requires `p_override_ineligible = true`.
- Resolving a scheduling poll atomically creates (or updates `linked_event_id`) a `confirmed` event, seeds `event_participants` with initial RSVPs mapped from votes (`preferred/available → going`, `maybe → maybe`, `unavailable → not_going`, no vote → `no_response`), schedules default reminders (`24h`, `2h`), and recalculates conflicts for all participants.

---

## 3. Cross-Band Calendar & Conflict Detection (`AC-11`, `AC-12`, `AC-25`, `AC-26`)

### 3.1 Active Schedule Union (Per User)
1. **Confirmed band events** (`status = 'confirmed'`, active membership, `rsvp_status <> 'not_going'`, `end_at > now()`) → tier `confirmed`.
2. **Private busy events** (`personal_events.is_busy = true`, `end_at > now()`) → tier `private_busy`.
3. **Tentative band events** (`status = 'tentative'`, active membership, `rsvp_status <> 'not_going'`, `end_at > now()`) → tier `proposed`.
4. **Open scheduling poll options** (`poll.status = 'open'`, not past deadline, active `poll_participants`, caller did not vote `unavailable`, `end_at > now()`) → tier `proposed`.

### 3.2 Pairwise Overlap & Travel Buffer Rules (`AC-25`)
- Two options belonging to the **same `poll_id`** are never compared against each other.
- **Strict overlap:** `A.start_at < B.end_at AND A.end_at > B.start_at`. Adjacent events (`A.end_at = B.start_at`) have **zero overlap**.
- **Overlap severity:**
  - `high`: `(confirmed | private_busy)` vs `(confirmed | private_busy)`
  - `medium`: `(confirmed | private_busy)` vs `proposed`
  - `low`: `proposed` vs `proposed`
- **Optional travel/prep buffer (`travel_buffer_minutes > 0`):** For non-overlapping `(confirmed | private_busy)` pairs where `0 <= gap_minutes < travel_buffer_minutes`, record `conflict_kind = 'travel_buffer'`, `severity = 'medium'`, `gap_minutes`.

### 3.3 Cross-Band Conflict Privacy (`AC-26`)
- `user_conflicts` is strictly `user_id = auth.uid()` via RLS.
- Inside `get_poll_recommendations()`, `known_permitted_conflict_count` counts **only** participants whose `user_privacy_settings.share_cross_band_conflict_indicator = true` (default `false`) AND never returns any conflicting band name, event title, personal event title, or time window.
