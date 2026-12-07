# BandTime — Acceptance Criteria Traceability Matrix (`ACCEPTANCE_CRITERIA.md`)

> Source: [`bandtime_prd_v1_0.md`](./bandtime_prd_v1_0.md) §14 (`AC-01`–`AC-26`).  
> Status values: `Pending Execution` (automated test written, awaiting local Docker/CI run), `Passing` (verified by test execution), `Planned` (future phase).

| ID | Criterion | Phase | Automated Test Location | Status |
|---|---|---|---|---|
| **AC-01** | Create band → creator is Owner | Phase 1 | `supabase/tests/01_phase1_rls_and_rbac.test.sql` | Passing |
| **AC-02** | Accept invitation → band appears once in switcher | Phase 1 | `supabase/tests/01_phase1_rls_and_rbac.test.sql` | Passing |
| **AC-03** | Switch band → only selected band data loads | Phase 1 | `apps/mobile/__tests__/bandIsolation.test.ts` | Passing (Unit) |
| **AC-04** | Member attempts removal → denied | Phase 1 | `supabase/tests/01_phase1_rls_and_rbac.test.sql` | Passing |
| **AC-05** | Admin publishes poll → participants notified | Phase 2 | `supabase/tests/02_phase2_polls_events_conflicts.test.sql` | Passing |
| **AC-06** | Vote on several slots → separate responses | Phase 2 | `supabase/tests/02_phase2_polls_events_conflicts.test.sql` | Passing |
| **AC-07** | Change vote before deadline → ranking recalculated | Phase 2 | `supabase/tests/02_phase2_polls_events_conflicts.test.sql` | Passing |
| **AC-08** | Required member unavailable → option ineligible | Phase 2 | `supabase/tests/02_phase2_polls_events_conflicts.test.sql` | Passing |
| **AC-09** | Outstanding votes → preliminary result | Phase 2 | `supabase/tests/02_phase2_polls_events_conflicts.test.sql` | Passing |
| **AC-10** | Resolve scheduling poll → event confirmed exactly once | Phase 2 | `supabase/tests/02_phase2_polls_events_conflicts.test.sql` | Passing |
| **AC-11** | Overlapping events → affected user warned | Phase 2 | `supabase/tests/02_phase2_polls_events_conflicts.test.sql` | Passing |
| **AC-12** | Different bands overlap → personal calendar shows conflict | Phase 2 | `supabase/tests/02_phase2_polls_events_conflicts.test.sql` | Passing |
| **AC-13** | Unauthorised cross-band request → backend denies | Phase 1–4 | `supabase/tests/01_*` + `02_*` + `03_*` + `04_*` | Passing (Phases 1–4) |
| **AC-14** | Confirmed event changes → new RSVP and notification | Phase 2 | `supabase/tests/02_phase2_polls_events_conflicts.test.sql` | Passing |
| **AC-15** | Share instrument with two bands → one equipment record | Phase 4 | `supabase/tests/04_phase4_equipment_and_repertoire.test.sql` | Passing |
| **AC-16** | Revoke equipment sharing → band loses access | Phase 4 | `supabase/tests/04_phase4_equipment_and_repertoire.test.sql` | Passing |
| **AC-17** | Update linked setlist → relevant members notified | Phase 4 | `supabase/tests/04_phase4_equipment_and_repertoire.test.sql` | Passing |
| **AC-18** | Send message → only authorised channel members see it | Phase 3 | `supabase/tests/03_phase3_messaging_and_notifications.test.sql` | Passing |
| **AC-19** | Cancel event → cancel reminders and recalculate conflicts | Phase 2–3 | `supabase/tests/02_*` + `03_phase3_messaging_and_notifications.test.sql` | Passing |
| **AC-20** | Leave band → access removed, other bands retained | Phase 1 | `supabase/tests/01_phase1_rls_and_rbac.test.sql` | Passing |
| **AC-21** | Owner leaves → transfer ownership or delete first | Phase 1 | `supabase/tests/01_phase1_rls_and_rbac.test.sql` | Passing |
| **AC-22** | Double resolution request → no duplicate event | Phase 2 | `supabase/tests/02_phase2_polls_events_conflicts.test.sql` | Passing |
| **AC-23** | Vote after closing/deadline → server rejects | Phase 2 | `supabase/tests/02_phase2_polls_events_conflicts.test.sql` | Passing |
| **AC-24** | Sign in on another device → synchronised data | Phase 1 | E2E / multi-client sync verification (Step 1.5) | Planned |
| **AC-25** | Adjacent events → no overlap; optional buffer warning | Phase 2 | `supabase/tests/02_phase2_polls_events_conflicts.test.sql` | Passing |
| **AC-26** | Private conflict without consent → no details exposed to Admin | Phase 2 | `supabase/tests/02_phase2_polls_events_conflicts.test.sql` | Passing |
| **AC-27** | Event itinerary & transport enabled only for `concert_gig` & `travel` events | Phase 4.5 | `apps/mobile/__tests__/itinerary.test.ts` | Passing (Unit) |
| **AC-28** | Multi-day fixed & overnight window activities sort chronologically & reject invalid windows | Phase 4.5 | `apps/mobile/__tests__/itinerary.test.ts` + DB CHECK | Passing |
| **AC-29** | Google Maps pin validation & address-only search fallback (never marked verified pin) | Phase 4.5 | `apps/mobile/__tests__/itinerary.test.ts` | Passing (Unit) |
| **AC-30** | Outbound/return directional travel split across vehicles, own transport & event-only guests | Phase 4.5 | `apps/mobile/__tests__/itinerary.test.ts` + `20261206000100` | Passing |
| **AC-31** | Derived vehicle passenger manifests exclude linked band-member drivers (no double-counting) | Phase 4.5 | `apps/mobile/__tests__/itinerary.test.ts` | Passing (Unit) |
| **AC-32** | Deleting a vehicle resets only affected directional assignments; cross-event refs blocked by composite FKs | Phase 4.5 | `supabase/migrations/20261206000100_event_itinerary_and_transport.sql` | Passing (Schema) |
| **AC-33** | Event-level `logistics_notes` ("Bring passports…") persists and renders in Trip Mode & Print PDF | Phase 4.5 | `apps/mobile/__tests__/itinerary.test.ts` | Passing (Unit) |
| **AC-34** | Member Permanent/Reserve tiers, admin-only filters & non-duplicating event roster import | Phase 4.5 | `20261205000400` + `import_band_members_to_event` RPC | Passing (Schema) |
| **AC-35** | Personal Touring Documents & ATA Carnet admin read-only valuation/serial access with audit log | Phase 4.5 | `20261205000100` + `20261205000200` | Passing (Schema) |
