<!--
NOTE FOR ANTIGRAVITY / AI AGENTS — PRD v1.4 (2026-12-12, Claude Code, branch feature/web-sr-locale)
Already done in this revision, do not redo or revert:
  * Serbian (sr-Latn) is a shipped language for bandtime.app and the mobile app (§1, §12, §15, §18.6).
  * New §18.6 Website Localization: /sr/ mirror pages, in-place translation of /confirmed, /join, /open,
    EN/SR switcher, hreflang/canonical/sitemap, Serbian copy rules.
  * Slogans "In The Pocket" and "Plan less. Play more." are never translated (§18.1).
  * Website copy uses the en dash "–" (spaced), never the em dash "—" — English and Serbian (§18.6).
  * §18.4 now describes the live landing page (14-day trial + pricing) instead of the old Private Beta brief.
  * Duplicate section number 15 fixed: Touring is now §16, Files §17, Website §18, Monetization §19.
  * The app does NOT generate ATA Carnet documents: it exports PDF gear sheets (item / gear group). Website and PRD copy
    say "Gear Inventory & PDF Document Export" / "Inventar opreme i izvoz dokumenata u PDF formatu" (§18.4, §18.6).
    Same correction done in the app paywall (src/lib/billing.ts) and Equipment intro slide (src/lib/intro.ts, app/intro.tsx).
  * Phase 5 list and open decisions cleaned up (delivered/decided items removed); member swipe (§16.4) aligned with §17.3.
Also done: mobile app Serbian copy keeps the slogans in English (apps/mobile/src/i18n/sr.ts brand.slogan / heroSubheadline, Home tagline).
-->

# BandTime — PRD v1.4 (Product, Monetization & Website Source of Truth)

English product, monetization, architecture, and website source of truth for **BandTime (`bandtime.app`)** — **"In The Pocket"** (*"Plan less. Play more."*). Approved product direction is multi-band foundation, structured availability voting, unified conflict-aware calendar with multi-day spans & swipe navigation, touring & gig logistics, setlists, band file management, uniform cross-platform subscriptions, and an English + Serbian (Latin script) interface for the app and website.

## 1. Product overview

**BandTime** (`bandtime.app`) is a mobile-first collaboration app for working musicians, bands, touring crews, and band managers. Its central purpose is to eliminate scheduling chaos across rehearsals, concerts, studio sessions, and road trips — replacing fragmented group chats with structured availability voting, a unified multi-band calendar, live setlists, gig itineraries, and shared band files.

Approved direction: multi-band workspace isolation, structured voting, unified personal calendar with private cross-band conflict detection, live setlist building, touring/transport logistics, and band file management.

Production stack & rollout: iOS and Android (React Native / Expo), English and Serbian (Latin script, `sr-Latn`) interface in the app and on `bandtime.app` (see §18.6), Supabase Cloud EU (Frankfurt) backend with strict Row-Level Security, Resend transactional email (`noreply@bandtime.app`), and Netlify hosting for `bandtime.app`.

One account can belong to multiple independent band workspaces. Each workspace owns its events, polls, members, messages, songs, setlists, shared files, itineraries, and shared equipment. Personal calendar, personal touring documents, and personal equipment belong strictly to the user.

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

Non-functional requirements: iOS/Android portrait, light/dark themes, 12/24-hour and locale date formats, kg/lb, multiple currencies, translation-ready architecture (shipped locales: `en`, `sr-Latn`; app copy in `apps/mobile/src/i18n/`), accessible contrast/text/screen readers, cached calendar and event details for offline reading, reconnect/refresh, loading/error/retry/empty states, pagination, reliable backups. Voting and messaging need internet in MVP. Mark cached data as stale and clear protected cache when membership is revoked or user logs out.

## 13. Delivery roadmap and scope

Phase 1 — Foundation: authentication, profiles/privacy, bands, band switcher, roles, invitations, member directory; establish database migrations and RLS tests first.

Phase 2 — Core value: events and RSVP, polls, recommendation engine, personal calendar, multi-band conflicts, private availability. This is the primary product priority after foundation.

Phase 3 — Communication: independent chat, announcements, event discussions, in-app and push notifications, event/poll reminders.

Phase 4 — Resources: personal/band inventory, sharing, equipment checklist, song library, setlists, event links.

Phase 5 — Post-MVP: recurring events, external calendars, venue directory, equipment Excel export, ATA Carnet document generation, expenses, gig revenue, fee splitting, contracts, stage plot builder, technical rider, concert history, AI assistant. Do not implement without approval. Already approved and delivered, so removed from this list: transport planning, gig itineraries and print PDFs, equipment PDF export (single item and gear group sheets), personal touring documents and event-only guests/crew (§16).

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

Open decisions: web client, member/band limits, exact role and privacy defaults beyond the specified rules, notification infrastructure/costs, retention/deletion policy, final technology versions, further languages beyond English and Serbian. Confirm these without silently expanding scope.

Decided since v1.0: name **BandTime** (`bandtime.app`), pricing (§19.1), languages English + Serbian Latin (§18.6).

Positioning: final tagline *"Plan less. Play more."* with the slogan *"In The Pocket"* (§18.1).

The agreed conclusion is to build the multi-band foundation, structured voting and cross-band calendar first. Proposed details are working defaults pending implementation review, not independent user approval of every parameter.

## Appendix A. Claude implementation brief

Act as a senior product architect, UX/UI designer, database architect and full-stack mobile engineer. Treat this PRD as the source of truth. Analyse it before coding; identify gaps, contradictions, edge cases and risks. Validate the stack. Produce an architecture, database schema with constraints/indexes, RLS and permission matrix, navigation/screen inventory, design system, business logic, dependency-ordered implementation plan and acceptance test strategy. List unresolved decisions. Do not change approved rules or add post-MVP features without approval.

Maintain PRD.md, ARCHITECTURE.md, DATABASE_SCHEMA.md, BUSINESS_RULES.md, DESIGN_SYSTEM.md, DEVELOPMENT_PLAN.md, ACCEPTANCE_CRITERIA.md and CHANGELOG.md. Start with product analysis and architecture; after approval implement Phase 1. Use migrations, automated tests, representative multi-band fixtures and explicit security tests. Never claim a feature is complete without running its tests. Report blockers and assumptions.

Suggested test fixtures: user A is Owner of Band A and Member of Band B; user B is Admin of Band B only; user C has no membership. Create overlapping events, private availability, shared equipment and a poll with a required drummer. Test unauthorised reads/writes, realtime and file access, expiry, simultaneous resolution and membership revocation. Treat any implementation clarification in this document as a proposed default to validate during architecture review.

---

## 16. Touring, Production & Logistics Extensions (v1.1)

The following capabilities extend BandTime v1.0 while reusing the same Supabase schema, band-isolation RLS helpers (`is_band_member`, `is_band_admin`, `is_event_visible`), authentication, and dark studio design system.

### 16.1 Event Itinerary & Transport (Concerts / Gigs / Travel)
- **Scope:** Enabled for `concert_gig` and `travel` events (extending `public.events` with `departure_city`, `destination_city`, and `logistics_notes` — e.g., *"Bring passports, ATA Carnet docs, stage attire"*).
- **Multi-Day Chronological Itinerary:** Supports 10 optional, repeatable activity types (`assembly`, `departure`, `travel`, `accommodation`, `soundcheck`, `meal`, `concert`, `return_departure`, `arrival`, `other`) with either **Fixed Time** (`HH:mm`, 24-hour) or **Time Window** (`From`–`To`, supporting overnight end dates), formatted as `DD/MM/YYYY` in the event IANA time zone (default `Europe/Belgrade`).
- **Google Maps & Contacts:** Accepts verified HTTPS Google Maps pin links (`maps.app.goo.gl`, `google.com/maps`) and provides a non-verified URL-encoded search link fallback when only an address is provided. Driver phones expose normalized `tel:` links.
- **Unified Event Roster & Directional Travel:** Extends `public.event_participants` (nullable `user_id`) to combine band members (Permanent & Reserve selectable per event without mutating `band_members`) and event-only guests/crew/technicians. Each participant has independent `outbound` and `return` travel modes (`Assigned Vehicle`, `Own Transport`, `Other Transport`, `Not Assigned`), optional notes, bulk directional assignment, and non-duplicating `Import Band Members`.
- **Drivers, Vehicles & Derived Manifests:** Independent `event_drivers` and `event_vehicles` (`car`, `van`, `minibus`, `bus`, `truck`, `other`) with M:N driver assignments. Vehicle `Outbound` and `Return` passenger manifests are strictly derived from participant directional assignments (excluding linked band-member drivers from passenger counts to prevent double-counting). Deleting a vehicle resets only affected directional assignments to `Not Assigned`.
- **Activity Participation Scoping:** Activities default to all event participants or can be scoped to explicit participant IDs; empty selected scopes (e.g., after participant removal) are flagged for review.
- **Trip Mode & Print PDF:** Read-only Trip Mode hides edit/delete chrome on the road; `Print / Export PDF` (`expo-print` + `expo-sharing`) outputs a print-friendly itinerary, pinned Trip Notes banner, map URLs as text, and transport manifests.

### 16.2 Personal Touring Documents & Audit Log
- Band members may privately store touring documents (`Passport`, `Personal ID` front & back, `Musician License`) in `user_personal_documents` with strict self + Band Admin RLS, PDF export with embedded base64 photos, and immutable `document_share_logs`.

### 16.3 Equipment Gear Groups & Admin ATA Carnet Access
- Owners retain edit/view access to their equipment across all bands; Band Admins gain read-only **ATA Carnet** access to valuation and serial numbers on gear shared with their band.
- Reusable **Gear Groups** (`equipment_groups`, `equipment_group_items`) allow bundling gear per touring rig or gig.

### 16.4 Member Permanent / Reserve Tiers & Swipe Actions
- `band_members.member_tier` distinguishes `permanent` members from `reserve` (sub) members, with Admin-only filtering (`All | Permanent | Reserves | Inactive`), bidirectional card swipe (`Right → Edit` via the unified member edit sheet in §17.3, `Left → Remove`); archiving/restoring is done by setting Status to Inactive/Active in that sheet.

### 16.5 Scheduling & Setlist Usability Upgrades
- **Single-Date Scheduling Polls:** `date_time` and `event_option` polls may publish with **1+** options (with quick `+ Same day, new time` and `+ Add date` controls).
- **Setlist Builder:** Live prefix-first song autocomplete against the band song library (`Add song`), native **Hold + Drag anywhere on card** vertical reordering (`RNLongPressGestureRecognizer` with zero mid-drag re-renders), bidirectional swipe (`Right → Edit`, `Left → Delete`), and Live Stage Now Playing mode.


---

## 17. File Management, Dashboard & UX Refinements (v1.2)

### 17.1 Band File Management & Event Attachments
- **Dedicated File Management Library:** Per-band private file repository backed by `public.band_files`, `public.event_files`, and private Supabase Storage bucket `band-files` (50 MB per file).
- **4 Strictly Validated Categories:**
  - **Document:** `PDF`, `DOCX`
  - **Photo:** `JPEG`, `PNG`, `HEIC`
  - **Audio:** `MP3`, `WAV`, `FLAC`
  - **Video:** `MPEG`, `MP4`, `MOV`
- **Role-Based Upload & Approval Governance:**
  - Band **Owners** and **Admins** upload files directly (`approval_status = 'approved'`), rename, replace, delete, and attach files to events.
  - Regular **Members** may submit files only when enabled by the Owner/Admin (`bands.allow_member_file_uploads`), entering a **Pending Approval** queue where Owner/Admin approves or rejects with one tap.
- **Duplicate Filename Protection:** Uploading a file whose name already exists in the band prompts the Admin to either **Replace original** (overwrites storage object, increments version, preserves event attachments) or **Save as incremental version** (auto-names `filename v2.ext`, `v3`, etc.).
- **File List & Swipe Actions:** Filterable by `All | Document | Photo | Audio | Video`; each row shows **Name** (plus version badge), **Type** (category + format + size), and **Date added** (`DD/MM/YYYY`). Unified swipe actions: **Swipe Right → Edit** (Rename + native Export/Share sheet) and **Swipe Left → Delete**.
- **Event File Attachments & Indicator:** Event creation provides an **`Attach file +`** button opening a full-screen searchable Band File Database picker (with 4 category tabs, multi-select, and an in-modal **`From phone`** upload sheet for Admins). Event cards on Calendar and Home Dashboard display a bold yellow folded-corner document icon (`BandFileIcon`) whenever files are attached.

### 17.2 Home Dashboard & Manual Setlist Linking
- **Going-Only Upcoming Event Hero Cards:** The vivid yellow hero section on the Band Dashboard shows **only** upcoming events where the user has RSVP'd **Going** — displaying up to **3 cards** ordered chronologically (earliest date first).
- **Explicit Admin Setlist Linking:** Event creation includes an optional **"Link setlist"** selector backed by `public.event_setlists` (defaults to **None**; never auto-attaches a setlist). Event Detail shows the linked setlist or `None linked`.

### 17.3 Account Ownership, Unified Member Swipe & Date Typing
- **Unified Member Swipe Edit:** Member cards keep only **Documents** as an inline button; **Swipe Right → Edit** opens one unified modal where **Account Name** (`First name`, `Last name`, `Nickname`) is editable **exclusively by the account owner** (enforced in UI and by `profiles_update_self` RLS — neither Band Admins nor Band Owners can edit another user's name), while **Permanent/Sub tier, Status, Band Role, Instruments, and Musical Roles** are editable by Band Owner/Admin.
- **Direct Date Typing on Personal Documents:** `Date issued` and `Valid thru date` support both direct numeric typing (`YYYY-MM-DD` with auto-hyphens) and tapping the calendar icon for the visual modal picker.

### 17.4 Verified Email Onboarding & Production Cloud Stack
- **Email-First Verification Flow:** New sign-ups land on a **"Check your inbox"** screen; verification emails send from `BandTime <noreply@bandtime.app>` via Resend SMTP and redirect through `https://bandtime.app/confirmed`, which automatically deep-links back into the BandTime app directly at **Step 1: Profile Setup → Step 2: Create Band**.
- **EU Data Residency:** Hosted on Supabase Cloud Frankfurt (`eu-central-1`) with strict RLS + Netlify (`bandtime.app`).

---

## 18. Brand Identity & Website Design Brief (`bandtime.app`)

Use this section as the creative & structural brief when generating or upgrading the **`bandtime.app`** marketing website (deployed from `apps/web/` on Netlify).

### 18.1 Brand Positioning & Voice
- **Product Name:** BandTime
- **Domain:** `https://bandtime.app`
- **Primary Tagline:** *"Plan less. Play more."*
- **Secondary Slogan:** *"In The Pocket"*
- **Slogans are never translated:** *"Plan less. Play more."* and *"In The Pocket"* stay in English in every language, on the website and in the app.
- **One-Line Pitch:** Multi-band scheduling, structured rehearsal voting, live setlists, gig itineraries, and shared band files – built for working musicians who play in more than one band.
- **Tone of Voice:** Musician-first, backstage-authentic, energetic, concise, zero corporate jargon. Speaks like a sharp bandleader who respects everyone's time.

### 18.2 Visual Identity & Design Tokens (Dark Studio Neon)
- **Aesthetic:** Deep violet-black studio surfaces (never pure `#000000`) illuminated by ambient stage-neon radial glows (Magenta + Violet + Cyan) and crisp Bento cards.
- **Core Color Palette:**
  - Canvas Background: `#161421` (`neutral950`)
  - Surface / Card: `#1E1B2E` (`neutral900`)
  - Elevated Surface: `#262238` (`neutral850`)
  - Borders: Subtle `#312C47`, Default `#423C5C`
  - Text: Primary `#F7F5FC`, Secondary `#D2CEE3`, Muted `#968FB3`
  - Brand Magenta (Primary CTA): `#E9609B`
  - Brand Cyan (Secondary / Links / Focus): `#46BBCA`
  - Brand Yellow (Hero Highlight & Custom Icon Accent): `#E8E138`
  - Brand Violet (Gradient Pair / Stage Glow): `#8A38F5`
  - Semantic Status: Emerald `#2CE59B` (Confirmed / Going), Amber `#FFB020` (Tentative / Reserve), Coral `#FF4D6D` (Conflict / Danger)
- **Signature Gradients:**
  - Stage Neon CTA: `linear-gradient(135deg, #E9609B 0%, #8A38F5 100%)`
  - In The Pocket Accent: `linear-gradient(90deg, #E9609B, #8A38F5, #46BBCA)`
- **Typography:** `Plus Jakarta Sans` (700/800) for display headlines & wordmark; `Inter` (400/500/600/700) for body copy and UI labels.
- **Logo & Custom Icons:**
  - Official BandTime vector mark (`favicon.svg` in `#E9609B` Magenta) paired with the Cyan `#46BBCA` custom logotype and Yellow `#E8E138` *"In The Pocket"* slogan.
  - Custom rounded-stroke monoline icon set (`#E8E138` Yellow): **File/Document**, **Event**, **Instrument (Guitar)**, **Member**, **Song**, **Reminder (Bell)**, and **Band Board (Megaphone)**.

### 18.3 Target Personas & Value Pillars
1. **The Multi-Band Musician:** Plays in 2–4 projects; needs one unified calendar that privately warns about double-bookings without leaking details of one band to another.
2. **The Bandleader / Manager:** Tired of 60-message WhatsApp threads just to pick a Tuesday rehearsal; needs 1-tap availability polls, permanent vs. reserve sub rosters, and instant setlist sharing.
3. **The Touring / Gigging Band:** Needs multi-day itineraries (departure, soundcheck, hotel, venue pin), van/bus driver & passenger manifests, print-ready PDFs, PDF gear lists (serials, weights, values) for customs and insurance paperwork, private passport/license packets, and a shared stage-plot/audio-stem file library.

### 18.4 Landing Page Structure (`bandtime.app/`, as live)
The live page (`apps/web/index.html`, Serbian mirror `apps/web/sr/index.html`) has replaced the earlier Private Beta brief; it sells the 14-day trial and subscription from §19.1.
1. **Sticky Glass Header:** official logo lockup, anchor links (`Features`, `Touring & Files`, `Multi-Band`, `Pricing`) + `/support`, EN/SR language switch, primary CTA `Get the App`.
2. **Hero:** stage-neon aura, *"BandTime • In The Pocket • iOS & Android"* pill, headline *"Your entire band, in sync. From the rehearsal room to the border."*, CTAs `Start 14-Day Free Trial` + `Explore Features`, Home Dashboard phone shot.
3. **Problem → Solution Strip:** *"Before BandTime"* (group chat chaos) vs. *"In The Pocket with BandTime"*.
4. **Core Features Bento Grid (6 cards):** Multi-Band Calendar & Conflict Detection, Availability Polls, Setlists & Live Stage Mode, Permanent & Reserve Lineup, Band File Library & Event Attachments, Band Chat/Announcements/Polls – followed by a Setlist spotlight.
5. **Touring:** itineraries/drivers/vehicles, gear inventory & PDF document export, encrypted touring vault, itinerary phone shot.
6. **Multi-Band Advantage:** one subscription follows the musician across unlimited bands.
7. **Pricing:** Annual/Monthly toggle (§19.1), six feature checkmarks, *"Gear Reality Check"*.
8. **Trust Strip:** cross-band privacy, EU hosting (Frankfurt), data export/deletion.
9. **Musician Testimonials:** auto-scrolling carousel.
10. **Final CTA:** *"Plan less. Play more."*, App Store / Google Play badges (mailto until store listings exist, §19.4).
11. **Footer:** `hello@bandtime.app`, `support@bandtime.app`, `/privacy`, `/terms`, `/support`, © BandTime.

A *"How it works"* 3-step section from the original brief is not on the live page; add it only if requested.

### 18.5 Mandatory Functional Web Routes (Do Not Break on Redesign)
Any redesigned website deployed to `apps/web/` on Netlify **must preserve** these functional routes. Their URLs are language-neutral: never move or duplicate `/confirmed`, `/join` or `/open` under `/sr/` (they translate in place, §18.6).
- **`/confirmed`** (`apps/web/confirmed/index.html`) — Supabase email verification deep-link bridge (preserves `#access_token` / `?code` and forwards to `bandtime://auth-callback` or validated `exp://` dev redirect, with desktop fallback).
- **`/join` & `/join/*`** (`apps/web/join/index.html`) — Band invitation deep-link bridge (`bandtime://join/<token>`).
- **`/privacy`** (`apps/web/privacy/index.html`) — App Store & Google Play privacy policy.
- **`/support`** (`apps/web/support/index.html`) — Support & contact page (`support@bandtime.app`).
- **`/terms`** (`apps/web/terms/index.html`) — Terms of Service (uniform subscriptions, 14-day trial, user content ownership, export verification disclaimer).
- **`/open`** (`apps/web/open/index.html`) — internal Home Screen launcher for Expo Dev / TestFlight (`bandtime://`); not linked from public pages.
- Serbian mirrors **`/sr/privacy`**, **`/sr/support`**, **`/sr/terms`** carry the same legal/support content and must be kept in sync with the English pages.

### 18.6 Website Localization (English / Serbian)
- **Languages:** English (default, `x-default`) and Serbian in Latin script (`<html lang="sr-Latn">`, `hreflang="sr"`).
- **URL structure:** marketing pages are mirrored as static files: `/` ↔ `/sr/`, `/support` ↔ `/sr/support`, `/privacy` ↔ `/sr/privacy`, `/terms` ↔ `/sr/terms` (`apps/web/sr/`). Any copy change on an English page must be mirrored in its `sr/` copy in the same change.
- **Functional routes** (`/confirmed`, `/join/*`, `/open`) keep one URL and translate in place via `/i18n.js`: elements carry `data-i18n` keys, the page calls `BT.localize({...})` with the Serbian dictionary, dynamic strings use `BT.t(en, sr)`.
- **Language switch & memory:** EN/SR switch in every header; the choice is stored in `localStorage` (`bandtime_lang`). English mirrored pages redirect to the `/sr/` copy when the saved choice is SR, or on a first visit when the browser's primary language is `sr`, `hr`, `bs`, `sh` or `cnr`. `/sr/` pages never redirect, so shared Serbian links always open in Serbian. Switching keeps the current section anchor (`/#pricing` → `/sr/#pricing`).
- **SEO:** per-language `<title>` and meta description, self `canonical`, `hreflang` `en` / `sr` / `x-default` on every mirrored page, `og:locale` + `og:locale:alternate`, `sitemap.xml` with `xhtml:link` alternates, `robots.txt` pointing to the sitemap.
- **Serbian copy rules:** Latin script, informal *ti*, musician-first tone (§18.1); reuse app terminology from `apps/mobile/src/i18n/sr.ts` (*glasanje*, *obaveštenja*, *setlista*, *scenski režim*, *proba*, *svirka*, *tonska proba*, *oprema*); a rehearsal space is a *studio za probe* (never *sala za probe*); slogans stay in English (§18.1); prices are written `38,00 $` / `3,99 $`.
- **Feature claims:** never promise ATA Carnet document export; the app exports print-ready PDF gear sheets (single item or gear group) with serial numbers, weights and values. Use *"Gear Inventory & PDF Document Export"* / *"Inventar opreme i izvoz dokumenata u PDF formatu"*.
- **Typography (both languages):** never use the em dash "—"; use the en dash "–" with spaces between words and without spaces in ranges (`10–46`).

---

## 19. v1.3 Monetization, Calendar Polish & TestFlight Readiness

### 19.1 Uniform Cross-Platform Subscriptions (iOS App Store & Google Play)
- **Pricing Philosophy:** One flat price per user account — **no crippled read-only tiers**. A single subscription follows the musician across **unlimited band workspaces** with 100% of features unlocked for every member.
- **Plans (Synced 1:1 with `bandtime.app`):**
  - **14-Day Free Trial:** Auto-provisioned for all new accounts via `public.ensure_user_subscription()`.
  - **Annual Plan (Most Popular — Save 20%):** **`$38.00 / user / year`** (`$3.16 / month`, iOS product ID `app.bandtime.pro.annual`, Android product ID `bandtime_pro_annual`).
  - **Monthly Plan:** **`$3.99 / user / month`** (iOS product ID `app.bandtime.pro.monthly`, Android product ID `bandtime_pro_monthly`).
- **Database Schema (`public.user_subscriptions`):**
  - Stores `user_id`, `status` (`trialing | active | grace_period | canceled | expired`), `plan_id` (`annual | monthly`), `store` (`apple_app_store | google_play | expo_sandbox`), `product_id`, `trial_started_at`, `trial_ends_at`, `current_period_end`, `will_renew`, and `original_transaction_id` with strict user-owned RLS.
- **Mobile Screens:**
  - **Paywall & Plan Picker (`app/subscription/index.tsx`):** Official `BandTimeLogoFull` lockup, live trial/pro status pill, Annual vs. Monthly selector cards, Stage Neon gradient CTA (`Continue with Apple` / `Continue with Google Play` / `Start 14-Day Free Trial`), 6 full-power feature checkmarks (incl. "Gear Inventory, Gear Groups & PDF Exports"), *"Put it in perspective"* Gear Reality Check (2 sets of 10–46 strings/year, 3 pairs of drumsticks, 1 broken patch cable), mandatory **Restore Purchases** button, OS **Manage Subscription** link, auto-renewal legal disclosure, and clickable `Terms of Service` / `Privacy Policy` / `Support` links.
  - **Manage Subscription (`app/subscription/manage.tsx`):** Active plan summary, store badge, band coverage count, Switch Plan, Manage in App Store / Google Play deep-link, Restore Purchases, and a dev-only Expo Go QA Sandbox switcher (`14d Trial`, `Annual Pro`, `Monthly Pro`, `Expired`).
  - **Entry Point:** **More → Subscription & Billing** displays a live status pill (`Trial • 14d left`, `Annual Pro`, `Monthly Pro`, `Expired`).

### 19.2 Calendar Multi-Day Span Connectors & Swipe Navigation
- **Multi-Day Event Connector Bars (`src/lib/scheduling.ts`, `app/(tabs)/calendar.tsx`):** Events spanning 2+ calendar days (such as multi-day travel or tours) render as continuous `3.5px` band-colored horizontal bars underneath each 7-day calendar row (both Month Grid and Week Strip), with rounded start/end caps, flat week-boundary continuation edges, and up to 2 non-overlapping stacked lanes. Single-day events continue to display as dots inside the day cell.
- **Horizontal Swipe Navigation (`app/(tabs)/calendar.tsx`):** Swiping left/right on the calendar card jumps smoothly to the next/previous week (when collapsed, advancing the selected day pill by `±7` days) or next/previous month (when expanded), without interfering with vertical scroll or day taps.

### 19.3 iOS Fabric Modal & Touch Reliability
- **In-Modal Confirmation Overlays:** Full-screen modals (`ActivityModal.tsx`, `FilePickerModal.tsx`) render confirmation dialogs and error banners directly inside the active `<Modal>` instead of invoking a second competing root `<Modal>` via `Alert.alert`, preventing dropped touches and simultaneous iOS dismissal freezes.
- **Global Alert Host (`BandAlertHost.tsx`):** Uses a non-capturing `<View>` card inside `ModalBackdrop` so alert buttons respond crisply on the first tap across iOS Fabric and Android.

### 19.4 TestFlight & Store Release Checklist
- **App Config (`apps/mobile/app.json`):** `com.bandtime.app` (iOS & Android), `scheme: "bandtime"`, `usesAppleSignIn: true`, `newArchEnabled: true`.
- **Before App Store Connect / TestFlight Upload:**
  1. Configure `eas.json` (`eas build:configure`) and add App Store icon (`1024x1024`) + adaptive icon assets.
  2. Create `app.bandtime.pro.annual` (`$38.00/yr` + 14-day free trial intro offer) and `app.bandtime.pro.monthly` (`$3.99/mo` + 14-day free trial intro offer) in App Store Connect & Google Play Console.
  3. Wire native StoreKit 2 / Google Play Billing (`react-native-purchases` or `expo-iap`) inside `src/api/billing.ts` for native builds while keeping the same UI & Supabase sync.
