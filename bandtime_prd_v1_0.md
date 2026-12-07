# BandTime — PRD v1.0

English implementation source of truth. Read Appendix A before coding. Working title; approved product direction is multi-band foundation, voting and unified calendar.

## 1. Product overview

BandTime (working title) is a mobile-first collaboration app for musicians, bands and band managers. Its central purpose is to reduce the effort needed to arrange rehearsals, concerts and meetings, using structured availability voting rather than relying on group chat alone.

Approved direction: prioritise multi-band architecture, voting and a unified personal calendar with conflict detection. Communication and band resources build on that foundation.

MVP assumptions: iOS and Android, English interface, account registration and invitations. Business model, monetisation, web client and limits on bands or members remain undecided. The name has not been cleared for trademark or domain availability.

One account can belong to multiple independent band workspaces. Each workspace owns its events, polls, members, messages, songs, setlists and shared equipment. Personal calendar and personal equipment belong to the user.

## 2. Roles and permissions

Roles are assigned per band, never globally. The creator becomes Owner; each band has exactly one Owner.

Owner: all Admin rights; assign or revoke Admin roles, transfer ownership, delete band. Ownership must be transferred or the band deleted before leaving.

Admin: manage band profile, invite and remove ordinary members, create/edit/confirm events and polls, manage band equipment, repertoire and setlists. Cannot remove the Owner or grant Admin rights.

Member: view authorised band data; propose dates and songs; vote and RSVP; send messages; manage and share own equipment; view personal calendar. Proposals do not publish events without Admin approval.

All roles may manage their own profiles and privacy. Leaving or removal immediately revokes workspace access while preserving other memberships and personal resources. Historical records remain consistent.

## 3. Navigation and dashboards

Primary tabs: Home, Calendar, Polls, Messages, More. More contains Members, Equipment, Songs, Setlists and Settings. Band Switcher is available at the top and remembers the active band between sessions. Calendar also has a global All Bands view.

Band dashboard: next event, active polls, upcoming events, attendance overview, latest announcement, current setlist and unread messages.

Personal dashboard: upcoming events across all bands, outstanding votes, invitations, personal commitments and conflicts. Provide quick voting and RSVP actions.

Screen inventory: sign-in, registration, verification, password reset, profile/privacy, band creation/settings, invitations, member directory/detail, band and personal dashboards, calendar, event list/detail/editor, poll list/detail/editor/results, chat/announcements, song list/detail/editor, setlist list/editor, inventory list/detail/editor, notification centre/preferences.

## 4. AUTH, BAND and MEMBERS

AUTH: email/password, email verification, Google and Apple sign-in, forgot/reset password, logout and account deletion. Registration does not require band membership.

Profile fields: first name*, last name*, email*, time zone* (automatic or selected), nickname, phone, address, city, country, photo, instruments. Asterisk means required. Contact data belongs to the user; visibility is configurable. Address is private by default.

Personal documents (visas, border crossings & road trips): stored securely inside the user's profile and visible **only** to the member themselves and Band Owners/Admins of bands the member actively belongs to (never to regular bandmates). Only the member can create, edit, or delete their own documents; both the member and Band Admins can export/share individual documents or a complete travel packet (including all entered fields and attached photos). Every share/export action is recorded in an immutable backend audit log (`document_share_logs`) with timestamp, actor, band context, and exported document types. Supported document types:
- **Passport**: 1 photo, Name, Passport number, Date issued, Valid thru date, Issued by.
- **Personal ID**: 2 photos (front and back), ID number, Personal ID number, Address, Valid thru date.
- **Musician license**: 1 photo, License number, Issued by, Valid thru date.

BAND fields: name*, colour*, default time zone*, logo/photo, genre (multiple), description, home city, country, default rehearsal location. Colour identifies the band in the personal calendar.

Invitations: email or unique link; Pending, Accepted, Declined, Expired, Revoked. Proposed expiry: seven days. Admin can resend or revoke. Email-bound invitations require a matching verified email; generic links must use secure revocable tokens. Acceptance creates membership once, without duplication.

MEMBERS: linked user, band role, musical roles (multiple), instruments in this band, membership date and status (Active, Inactive, Invited, Left). Contact details respect privacy settings. Search by name, role or instrument.

## 5. EVENTS — scheduling and attendance

Event types: Rehearsal, Concert/Gig, Soundcheck, Meeting, Recording Session, Travel, Other.

Fields: title*, type*, band ID*, start*, end*, time zone*, invited members*; optional location name/address/map link, description, required members, linked setlist, required equipment, reminders, linked poll, attachments. End must be later than start.

States: Draft, Tentative, Confirmed, Completed, Cancelled. Admin may confirm directly or after a poll. Drafts are not published to participants. Tentative or confirmed events may be cancelled before completion. Completed and cancelled events are historical records.

RSVP: Going, Maybe, Not Going, No Response (default). Voting for a date is distinct from attendance confirmation. Material changes to a confirmed date, time or location reset RSVP to No Response and notify invitees. Cancelled events cancel scheduled reminders.

Admin can create and edit events; members can propose dates. Confirming an event must create calendar entries for invited users and notify them. Calendar visibility does not imply acceptance.

## 6. POLLS — voting and recommendations

Types: Date & Time, Location, Event Option (date/time and location), General Poll, Song Selection. General polls support single-choice or multiple-choice voting; scheduling polls require a response per option.

Settings: title, description, at least two options, selected participants or all members, required participants, deadline, minimum attendance, vote changes until closing, results visibility (during or after voting), optional linked event.

Availability values: Preferred = 3; Available = 2; Maybe = 1; Unavailable = 0; Not Voted = null (not equivalent to Unavailable). One response per participant per option; changes replace the previous response.

For each option calculate available_count (Preferred + Available), maybe_count, pending_count and score (sum of non-null weights). Eligible = every required participant is Preferred/Available AND available_count >= minimum attendance. Missing required responses cannot pass eligibility.

Rank eligible options first, then by available_count descending, score descending, known permitted conflict count ascending, pending_count ascending. Use stable option order to display exact ties; label ties as such. Show a preliminary label while any relevant votes are outstanding. No eligible option means no fully suitable recommendation; show closest option with unmet requirements. Never claim the score is a statistical probability.

Example: five musicians, drummer required, minimum four. Friday votes [3,2,2,0,2] yield 9 points and four available, but fail required-member rule. Saturday [2,3,2,3,1] yields 11 and four available; eligible. Sunday [0,2,1,2,3] yields 8 and three available; ineligible.

Poll states: Draft, Open, Closed, Resolved, Cancelled. Deadline prevents further voting server-side. Admin may close, extend an open poll, cancel or choose an option; warn on overriding unmet conditions. For new or materially changed options after voting begins, require a new poll or reset affected votes with notice (implementation clarification).

Resolution is transactional and idempotent: lock poll, store chosen option, create/update linked event once if scheduling-related, mark Confirmed, notify participants. General/song polls record a decision without creating an event. No automatic confirmation. Admin can choose a different option with warning. Results visibility and eligibility checks must be enforced server-side.

## 7. CALENDAR — cross-band conflicts

Global personal calendar aggregates invited events from all active memberships and private personal events. Views: All Bands, Selected Band, Personal Events; day, week, month and agenda. Filter by band, confirmation status and proposed slots. Display distinct band colours.

Check conflicts on event creation/edit, voting, RSVP, poll resolution and personal event creation/edit. Overlap rule: A.start < B.end AND A.end > B.start. Adjacent intervals do not overlap. Optional user-defined preparation/travel buffer may warn on insufficient gap.

High: confirmed vs confirmed, or private busy event. Medium: confirmed vs proposed or insufficient travel gap. Low: proposed vs proposed. Ignore cancelled, declined and completed historical events and non-selected options after poll resolution. Do not compare alternatives within the same poll as actual commitments.

Warn the affected user, showing their own event details and overlap duration. Never block a vote or RSVP automatically. When a new conflict arises after an event is confirmed, recalculate and notify the affected user. Avoid duplicate notifications for the same unchanged conflict.

Cross-band privacy: a band administrator must never see the other band's name, event, location, messages or membership. With explicit user permission, expose only a generic availability conflict indicator. Without permission, no cross-band conflict detail is exposed to the administrator. Personal busy events are private by default.

Personal availability: create/edit/delete private busy periods, e.g. work, travel or holiday. External Google, Apple and Outlook calendar integrations are post-MVP; internal calendar is sufficient initially.

## 8. EQUIPMENT — instruments and inventory

Categories: Instruments, Amplifiers, Audio Equipment, Effects, Accessories, Lighting, Other.

Fields: name*, category*, quantity* (positive integer), ownership type* (Personal/Band), owner* (user/band); brand, model, serial number, weight (kg), length/width/height (cm), purchase date/price, estimated current value, currency (required when monetary value exists), condition, storage location, photo, invoice/warranty attachment, notes.

Each uniquely serialised physical item is a separate record with quantity 1. Personal equipment is stored once and shared with selected bands through access records; the owner controls visibility and may revoke access. Financial values, serial numbers and invoice/warranty files may remain private. Band-owned equipment is managed by Admin/Owner.

Events may include equipment assignments, responsible transport person and packing checklist. Calculate total weight and totals separately by currency, identifying missing values. Warn if the same physical item is allocated to overlapping events without exposing another band's details. Revocation prevents future access; historical records must be handled without leaking private data.

## 9. SONGS and SETLISTS

SONGS: each band has its own repertoire. Fields: title*, rehearsal status*, artist/original performer, version/arrangement, duration, key, tempo (BPM), time signature, tuning, lead vocal, lyrics/notes, chord sheet, audio/video reference links, attachments. Status: New, In Practice, Ready, Archived.

Admin manages the repertoire. Members view and suggest songs; Admin can accept suggestions directly or create a poll.

SETLISTS: ordered songs for rehearsals, concerts or other activities. Create multiple lists, reorder by drag and drop, duplicate lists, add breaks and encore songs, link to events. Show title, artist, key, duration and total known duration; mark unknown durations. Changes to a setlist linked to an upcoming event notify relevant members. Version history is a proposed enhancement.

## 10. MESSAGES and NOTIFICATIONS

Each band has independent General Chat, Announcements (Admin publishing), Event Discussion and System Messages. Support text, links, images/documents, replies, reactions, pinning, timestamp, unread count and editing/deleting own messages. Direct messages are not required for MVP. System messages link to relevant events/polls/setlists.

Push and in-app notifications; email primarily for invitations, verification and security. High priority: invitation (invitee), event confirmation/change/cancellation (invitees), event reminders (relevant members), conflict (affected user), announcement (band members). Normal: new poll and resolution (participants), approaching deadline (nonresponders), attendance change (event Admin), new message (band members), setlist update (relevant members), equipment assignment (responsible person).

Default event reminders: 24 hours and 2 hours before start. Options: 7 days, 48 hours, 1 hour, 30 minutes, 15 minutes, custom. Reschedule jobs on event edits; cancel on cancellation; do not send obsolete reminders. Per-band notification preferences, chat mute and separate critical-notification controls. Respect OS permission; in-app inbox remains available. Deep links must re-check membership and access at opening. Avoid duplicate deliveries through idempotent jobs.

## 11. Data model and integrity

Core entities (logical names, not final SQL schema):

Identity: users, user_preferences, user_privacy_settings, bands, band_members, band_invitations, band_member_instruments.

Scheduling: events, event_participants, event_reminders, personal_events, polls, poll_options, poll_participants, poll_votes.

Resources: equipment, equipment_band_access, event_equipment, songs, song_suggestions, setlists, setlist_items, event_setlists.

Communication: conversations, messages, message_reads, notifications, notification_preferences, attachments, device_tokens, audit_logs.

Relationships: users and bands are many-to-many via band_members; band owns events, polls, conversations, songs and setlists. Event participants link event and user; poll options belong to poll; votes link option and participant. Equipment belongs to exactly one user or band; sharing links equipment to band. Event equipment and event setlists are join tables; setlist items reference songs and ordered positions.

Constraints: one active membership per user/band, exactly one Owner per band, one vote per option/participant, one RSVP per event/user. Band-specific rows have direct or indirect band_id. Cross-band foreign-key references must be rejected unless explicitly authorised personal sharing applies. Store UTC timestamps and IANA time zones; use decimal monetary values and ISO currency. Use transactions for voting/resolution, ownership changes and important mutations; audit critical changes. Index membership, event time ranges, poll options/votes, unread messages and scheduled reminders. Preserve historical consistency after membership removal.

## 12. Security and technical architecture

Mandatory: multi-tenant isolation, per-band RBAC, PostgreSQL Row-Level Security (RLS), server-side checks for every read/write, TLS, secure authentication, private storage with authorised access, revocable expiring invitations, rate limiting, privacy preferences, personal data export/deletion, audit trail and backups. Do not expose private fields through realtime subscriptions, push payloads, logs or cross-band queries. Recheck permissions for files and links. Never ship service-role secrets to clients.

Proposed stack: React Native + Expo, TypeScript, Expo Router, Supabase Auth/PostgreSQL/Realtime/Storage, Edge Functions or database functions, scheduled backend jobs, Expo Push Service, React Hook Form + Zod, TanStack Query and GitHub. Validate versions, compatibility, costs and deployment prerequisites before coding.

Non-functional requirements: iOS/Android portrait, light/dark themes, 12/24-hour and locale date formats, kg/lb, multiple currencies, translation-ready architecture, accessible contrast/text/screen readers, cached calendar and event details for offline reading, reconnect/refresh, loading/error/retry/empty states, pagination, reliable backups. Voting and messaging need internet in MVP. Mark cached data as stale and clear protected cache when membership is revoked or user logs out.

## 13. Delivery roadmap and scope

Phase 1 — Foundation: authentication, profiles/privacy, bands, band switcher, roles, invitations, member directory; establish database migrations and RLS tests first.

Phase 2 — Core value: events and RSVP, polls, recommendation engine, personal calendar, multi-band conflicts, private availability. This is the primary product priority after foundation.

Phase 3 — Communication: independent chat, announcements, event discussions, in-app and push notifications, event/poll reminders.

Phase 4 — Resources: personal/band inventory, sharing, equipment checklist, song library, setlists, event links.

Phase 5 — Post-MVP: recurring events, external calendars, venue directory, transport planning, equipment PDF/Excel export (including international travel inventory), expenses, gig revenue, fee splitting, contracts/documents, stage plot, technical rider, concert history, guest musicians, AI assistant. Do not implement without approval.

Release gate: complete and test phases 1–4, prioritising correctness and isolation over visual polish. Deliver incrementally; do not build everything in one step.

## 14. Acceptance criteria

AC-01 | Create band → creator is Owner.

AC-02 | Accept invitation → band appears once in switcher.

AC-03 | Switch band → only selected band data loads.

AC-04 | Member attempts removal → denied.

AC-05 | Admin publishes poll → participants notified.

AC-06 | Vote on several slots → separate responses.

AC-07 | Change vote before deadline → ranking recalculated.

AC-08 | Required member unavailable → option ineligible.

AC-09 | Outstanding votes → preliminary result.

AC-10 | Resolve scheduling poll → event confirmed exactly once.

AC-11 | Overlapping events → affected user warned.

AC-12 | Different bands overlap → personal calendar shows conflict.

AC-13 | Unauthorised cross-band request → backend denies.

AC-14 | Confirmed event changes → new RSVP and notification.

AC-15 | Share instrument with two bands → one equipment record.

AC-16 | Revoke equipment sharing → band loses access.

AC-17 | Update linked setlist → relevant members notified.

AC-18 | Send message → only authorised channel members see it.

AC-19 | Cancel event → cancel reminders and recalculate conflicts.

AC-20 | Leave band → access removed, other bands retained.

AC-21 | Owner leaves → transfer ownership or delete first.

AC-22 | Double resolution request → no duplicate event.

AC-23 | Vote after closing/deadline → server rejects.

AC-24 | Sign in on another device → synchronised data.

AC-25 | Adjacent events → no overlap; optional buffer warning.

AC-26 | Private conflict without consent → no details exposed to Admin.

## 15. Metrics and open decisions

Measure band activation (additional member + event), invitation acceptance, poll participation, time to decision (primary), event RSVP/attendance confirmation rate, conflicts detected, weekly active bands and retention. RSVP is not evidence of actual physical attendance.

Open decisions: final name, pricing/business model, web client, member/band limits, exact role and privacy defaults beyond the specified rules, localisation rollout, notification infrastructure/costs, retention/deletion policy, final technology versions. Confirm these without silently expanding scope.

Positioning: Less organising. More playing. Alternative: Your bands. Your music. One place. Other name ideas: BandTime, BandHub, InTune, BandMate, SoundCrew, Backstage, BandReady, BandFlow.

The agreed conclusion is to build the multi-band foundation, structured voting and cross-band calendar first. Proposed details are working defaults pending implementation review, not independent user approval of every parameter.

## Appendix A. Claude implementation brief

Act as a senior product architect, UX/UI designer, database architect and full-stack mobile engineer. Treat this PRD as the source of truth. Analyse it before coding; identify gaps, contradictions, edge cases and risks. Validate the stack. Produce an architecture, database schema with constraints/indexes, RLS and permission matrix, navigation/screen inventory, design system, business logic, dependency-ordered implementation plan and acceptance test strategy. List unresolved decisions. Do not change approved rules or add post-MVP features without approval.

Maintain PRD.md, ARCHITECTURE.md, DATABASE_SCHEMA.md, BUSINESS_RULES.md, DESIGN_SYSTEM.md, DEVELOPMENT_PLAN.md, ACCEPTANCE_CRITERIA.md and CHANGELOG.md. Start with product analysis and architecture; after approval implement Phase 1. Use migrations, automated tests, representative multi-band fixtures and explicit security tests. Never claim a feature is complete without running its tests. Report blockers and assumptions.

Suggested test fixtures: user A is Owner of Band A and Member of Band B; user B is Admin of Band B only; user C has no membership. Create overlapping events, private availability, shared equipment and a poll with a required drummer. Test unauthorised reads/writes, realtime and file access, expiry, simultaneous resolution and membership revocation. Treat any implementation clarification in this document as a proposed default to validate during architecture review.

---

## 15. Touring, Production & Logistics Extensions (v1.1)

The following capabilities extend BandTime v1.0 while reusing the same Supabase schema, band-isolation RLS helpers (`is_band_member`, `is_band_admin`, `is_event_visible`), authentication, and dark studio design system.

### 15.1 Event Itinerary & Transport (Concerts / Gigs / Travel)
- **Scope:** Enabled for `concert_gig` and `travel` events (extending `public.events` with `departure_city`, `destination_city`, and `logistics_notes` — e.g., *"Bring passports, ATA Carnet docs, stage attire"*).
- **Multi-Day Chronological Itinerary:** Supports 10 optional, repeatable activity types (`assembly`, `departure`, `travel`, `accommodation`, `soundcheck`, `meal`, `concert`, `return_departure`, `arrival`, `other`) with either **Fixed Time** (`HH:mm`, 24-hour) or **Time Window** (`From`–`To`, supporting overnight end dates), formatted as `DD/MM/YYYY` in the event IANA time zone (default `Europe/Belgrade`).
- **Google Maps & Contacts:** Accepts verified HTTPS Google Maps pin links (`maps.app.goo.gl`, `google.com/maps`) and provides a non-verified URL-encoded search link fallback when only an address is provided. Driver phones expose normalized `tel:` links.
- **Unified Event Roster & Directional Travel:** Extends `public.event_participants` (nullable `user_id`) to combine band members (Permanent & Reserve selectable per event without mutating `band_members`) and event-only guests/crew/technicians. Each participant has independent `outbound` and `return` travel modes (`Assigned Vehicle`, `Own Transport`, `Other Transport`, `Not Assigned`), optional notes, bulk directional assignment, and non-duplicating `Import Band Members`.
- **Drivers, Vehicles & Derived Manifests:** Independent `event_drivers` and `event_vehicles` (`car`, `van`, `minibus`, `bus`, `truck`, `other`) with M:N driver assignments. Vehicle `Outbound` and `Return` passenger manifests are strictly derived from participant directional assignments (excluding linked band-member drivers from passenger counts to prevent double-counting). Deleting a vehicle resets only affected directional assignments to `Not Assigned`.
- **Activity Participation Scoping:** Activities default to all event participants or can be scoped to explicit participant IDs; empty selected scopes (e.g., after participant removal) are flagged for review.
- **Trip Mode & Print PDF:** Read-only Trip Mode hides edit/delete chrome on the road; `Print / Export PDF` (`expo-print` + `expo-sharing`) outputs a print-friendly itinerary, pinned Trip Notes banner, map URLs as text, and transport manifests.

### 15.2 Personal Touring Documents & Audit Log
- Band members may privately store touring documents (`Passport`, `Personal ID` front & back, `Musician License`) in `user_personal_documents` with strict self + Band Admin RLS, PDF export with embedded base64 photos, and immutable `document_share_logs`.

### 15.3 Equipment Gear Groups & Admin ATA Carnet Access
- Owners retain edit/view access to their equipment across all bands; Band Admins gain read-only **ATA Carnet** access to valuation and serial numbers on gear shared with their band.
- Reusable **Gear Groups** (`equipment_groups`, `equipment_group_items`) allow bundling gear per touring rig or gig.

### 15.4 Member Permanent / Reserve Tiers & Swipe Actions
- `band_members.member_tier` distinguishes `permanent` members from `reserve` (sub) members, with Admin-only filtering (`All | Permanent | Reserves | Inactive`), bidirectional card swipe (`Right → Archive/Restore`, `Left → Remove`), and Admin member edit sheet.

### 15.5 Scheduling & Setlist Usability Upgrades
- **Single-Date Scheduling Polls:** `date_time` and `event_option` polls may publish with **1+** options (with quick `+ Same day, new time` and `+ Add date` controls).
- **Setlist Builder:** Live prefix-first song autocomplete against the band song library (`Add song`), native **Hold + Drag anywhere on card** vertical reordering (`RNLongPressGestureRecognizer` with zero mid-drag re-renders), bidirectional swipe (`Right → Edit`, `Left → Delete`), and Live Stage Now Playing mode.
