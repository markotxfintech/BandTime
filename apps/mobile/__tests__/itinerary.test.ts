import { describe, expect, it } from 'vitest';
import {
  buildItineraryPrintHtml,
  computeDirectionCounts,
  deriveVehicleManifests,
  formatActivitySchedule,
  formatDateDDMMYYYY,
  groupAndSortActivities,
  hasEmptySelectedScope,
  isValidGoogleMapsUrl,
  normalizeTelHref,
  resolveActivityMapLink,
  supportsEventItinerary,
  validateActivityInput,
} from '../src/lib/itinerary';
import type {
  BandEvent,
  EventDriver,
  EventItineraryActivity,
  EventParticipant,
  EventVehicle,
} from '../src/types/database';

describe('Event Itinerary & Transport domain logic', () => {
  it('enables itinerary only for concert_gig and travel events', () => {
    expect(supportsEventItinerary('concert_gig')).toBe(true);
    expect(supportsEventItinerary('travel')).toBe(true);
    expect(supportsEventItinerary('rehearsal')).toBe(false);
    expect(supportsEventItinerary('meeting')).toBe(false);
  });

  it('formats dates as DD/MM/YYYY and validates Google Maps pins + address search fallback', () => {
    expect(formatDateDDMMYYYY('2026-12-20')).toBe('20/12/2026');
    expect(isValidGoogleMapsUrl('https://maps.app.goo.gl/abc123XYZ')).toBe(true);
    expect(isValidGoogleMapsUrl('https://www.google.com/maps/place/Zagreb')).toBe(true);
    expect(isValidGoogleMapsUrl('http://maps.google.com/?q=Zagreb')).toBe(false);
    expect(isValidGoogleMapsUrl('https://evil.example.com/maps')).toBe(false);

    const pinResult = resolveActivityMapLink({
      google_maps_url: 'https://maps.app.goo.gl/xyz',
      address: 'Ilica 1, Zagreb, Croatia',
    });
    expect(pinResult).toEqual({ url: 'https://maps.app.goo.gl/xyz', isVerifiedPin: true });

    const fallback = resolveActivityMapLink({
      google_maps_url: null,
      address: 'Ilica 1, Zagreb, Croatia',
    });
    expect(fallback).toEqual({
      url: 'https://www.google.com/maps/search/?api=1&query=Ilica%201%2C%20Zagreb%2C%20Croatia',
      isVerifiedPin: false,
    });
  });

  it('normalizes international phone numbers to dialable tel: URIs', () => {
    expect(normalizeTelHref('+381 64 111-2222')).toBe('tel:+381641112222');
    expect(normalizeTelHref('064/111 22 22')).toBe('tel:0641112222');
    expect(normalizeTelHref('')).toBeNull();
  });

  it('validates fixed times, same-day windows, overnight windows, and optional travel address', () => {
    // Missing address for soundcheck -> invalid
    const missingAddr = validateActivityInput({
      activityType: 'soundcheck',
      name: 'Soundcheck',
      date: '2026-12-20',
      timeType: 'fixed',
      fixedTime: '18:00',
      participationScope: 'all',
      participantIds: [],
    });
    expect(missingAddr.valid).toBe(false);
    expect(missingAddr.errors.address).toBeDefined();

    // Missing address for travel -> valid
    const travelNoAddr = validateActivityInput({
      activityType: 'travel',
      name: 'Drive to Zagreb',
      date: '2026-12-20',
      timeType: 'window',
      windowFrom: '09:00',
      windowTo: '13:30',
      endDate: '2026-12-20',
      participationScope: 'all',
      participantIds: [],
    });
    expect(travelNoAddr.valid).toBe(true);

    // Same-day invalid window (end <= start) -> invalid
    const badWindow = validateActivityInput({
      activityType: 'meal',
      name: 'Late Dinner',
      address: 'Zagreb',
      date: '2026-12-20',
      timeType: 'window',
      windowFrom: '23:00',
      windowTo: '01:00',
      endDate: '2026-12-20',
      participationScope: 'all',
      participantIds: [],
    });
    expect(badWindow.valid).toBe(false);
    expect(badWindow.errors.windowTo).toBeDefined();

    // Overnight window crossing midnight -> valid
    const overnightWindow = validateActivityInput({
      activityType: 'meal',
      name: 'After-show Dinner',
      address: 'Zagreb',
      date: '2026-12-20',
      timeType: 'window',
      windowFrom: '23:00',
      windowTo: '01:00',
      endDate: '2026-12-21',
      participationScope: 'all',
      participantIds: [],
    });
    expect(overnightWindow.valid).toBe(true);
  });

  it('groups Belgrade -> Zagreb activities by day, sorts by start time & created_at, and flags empty selected scopes', () => {
    const base = {
      band_id: 'b1',
      event_id: 'e1',
      location_name: null,
      address: 'Zagreb, Croatia',
      google_maps_url: null,
      notes: null,
      updated_at: '2026-12-06T10:00:00Z',
    };

    const activities: EventItineraryActivity[] = [
      {
        ...base,
        id: 'a-return',
        activity_type: 'return_departure',
        name: 'Return Departure',
        activity_date: '2026-12-21',
        time_type: 'fixed',
        fixed_time: '09:00',
        window_from: null,
        window_to: null,
        end_date: null,
        participation_scope: 'all',
        participant_ids: [],
        created_at: '2026-12-06T10:05:00Z',
      },
      {
        ...base,
        id: 'a-dinner',
        activity_type: 'meal',
        name: 'Dinner',
        activity_date: '2026-12-20',
        time_type: 'window',
        fixed_time: null,
        window_from: '19:00',
        window_to: '20:00',
        end_date: '2026-12-20',
        participation_scope: 'selected',
        participant_ids: [],
        created_at: '2026-12-06T10:02:00Z',
      },
      {
        ...base,
        id: 'a-assembly',
        activity_type: 'assembly',
        name: 'Band Assembly',
        activity_date: '2026-12-20',
        time_type: 'fixed',
        fixed_time: '08:00',
        window_from: null,
        window_to: null,
        end_date: null,
        participation_scope: 'all',
        participant_ids: [],
        created_at: '2026-12-06T10:01:00Z',
      },
      {
        ...base,
        id: 'a-soundcheck',
        activity_type: 'soundcheck',
        name: 'Soundcheck',
        activity_date: '2026-12-20',
        time_type: 'fixed',
        fixed_time: '18:00',
        window_from: null,
        window_to: null,
        end_date: null,
        participation_scope: 'all',
        participant_ids: [],
        created_at: '2026-12-06T10:03:00Z',
      },
    ];

    const groups = groupAndSortActivities(activities);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.formattedDate).toBe('20/12/2026');
    expect(groups[0]?.activities.map((a) => a.id)).toEqual([
      'a-assembly',
      'a-soundcheck',
      'a-dinner',
    ]);
    expect(groups[1]?.formattedDate).toBe('21/12/2026');
    expect(formatActivitySchedule(activities[1]!)).toBe('19:00–20:00');
    expect(hasEmptySelectedScope(activities[1]!)).toBe(true);
    expect(hasEmptySelectedScope(activities[0]!)).toBe(false);
  });

  it('derives outbound/return vehicle manifests from synthetic split roster without double-counting linked drivers', () => {
    const vehicles: EventVehicle[] = [
      {
        id: 'v1',
        band_id: 'b1',
        event_id: 'e1',
        vehicle_type: 'van',
        registration: 'BG-101-AA',
        make_model: 'Mercedes Vito',
        driver_ids: ['d1'],
        created_at: '2026-12-06T10:00:00Z',
        updated_at: '2026-12-06T10:00:00Z',
      },
      {
        id: 'v2',
        band_id: 'b1',
        event_id: 'e1',
        vehicle_type: 'van',
        registration: 'BG-202-BB',
        make_model: 'VW Transporter',
        driver_ids: [],
        created_at: '2026-12-06T10:01:00Z',
        updated_at: '2026-12-06T10:01:00Z',
      },
    ];

    const drivers: EventDriver[] = [
      {
        id: 'd1',
        band_id: 'b1',
        event_id: 'e1',
        full_name: 'Member A',
        phone: '+38164111111',
        participant_id: 'pA', // Band member also driving Van 1
        created_at: '2026-12-06T10:00:00Z',
        updated_at: '2026-12-06T10:00:00Z',
      },
    ];

    const pBase = {
      band_id: 'b1',
      event_id: 'e1',
      is_required: false,
      rsvp_status: 'going' as const,
      rsvp_note: null,
      rsvp_updated_at: null,
      rsvp_reset_at: null,
    };

    const participants: EventParticipant[] = [
      {
        ...pBase,
        id: 'pA',
        user_id: 'uA',
        profile: { first_name: 'Member', last_name: 'A', nickname: null },
        outbound_mode: 'vehicle',
        outbound_vehicle_id: 'v1',
        return_mode: 'vehicle',
        return_vehicle_id: 'v1',
      },
      {
        ...pBase,
        id: 'pB',
        user_id: 'uB',
        profile: { first_name: 'Member', last_name: 'B', nickname: null },
        outbound_mode: 'vehicle',
        outbound_vehicle_id: 'v1',
        return_mode: 'own',
        return_vehicle_id: null,
      },
      {
        ...pBase,
        id: 'pC',
        user_id: 'uC',
        profile: { first_name: 'Member', last_name: 'C', nickname: null },
        outbound_mode: 'vehicle',
        outbound_vehicle_id: 'v2',
        return_mode: 'vehicle',
        return_vehicle_id: 'v1',
      },
      {
        ...pBase,
        id: 'pD',
        user_id: 'uD',
        profile: { first_name: 'Member', last_name: 'D', nickname: null },
        outbound_mode: 'own',
        outbound_vehicle_id: null,
        return_mode: 'own',
        return_vehicle_id: null,
      },
      {
        ...pBase,
        id: 'pGuest',
        user_id: null,
        guest_full_name: 'Guest technician',
        event_role: 'FOH Engineer',
        outbound_mode: 'vehicle',
        outbound_vehicle_id: 'v2',
        return_mode: 'unassigned',
        return_vehicle_id: null,
      },
    ];

    const outCounts = computeDirectionCounts(participants, 'outbound');
    expect(outCounts).toEqual({ total: 5, vehicle: 4, own: 1, other: 0, unassigned: 0 });

    const retCounts = computeDirectionCounts(participants, 'return');
    expect(retCounts).toEqual({ total: 5, vehicle: 2, own: 2, other: 0, unassigned: 1 });

    const manifests = deriveVehicleManifests(vehicles, drivers, participants);
    // Van 1: Member A is linked driver, so excluded from passenger manifests (no double count!)
    expect(manifests[0]?.drivers.map((d) => d.full_name)).toEqual(['Member A']);
    expect(manifests[0]?.outboundPassengers.map((p) => p.id)).toEqual(['pB']);
    expect(manifests[0]?.returnPassengers.map((p) => p.id)).toEqual(['pC']);

    // Van 2: Member C + Guest technician outbound, none return
    expect(manifests[1]?.outboundPassengers.map((p) => p.id)).toEqual(['pC', 'pGuest']);
    expect(manifests[1]?.returnPassengers).toHaveLength(0);

    // Print HTML includes event logistics_notes ("Bring passports")
    const fakeEvent = {
      id: 'e1',
      band_id: 'b1',
      title: 'Zagreb Club Show',
      event_type: 'concert_gig',
      status: 'confirmed',
      start_at: '2026-12-20T20:00:00Z',
      end_at: '2026-12-20T23:00:00Z',
      time_zone: 'Europe/Belgrade',
      location_name: 'Tvornica',
      location_address: null,
      location_map_url: null,
      departure_city: 'Belgrade',
      destination_city: 'Zagreb',
      logistics_notes: 'Bring passports and ATA Carnet papers!',
      description: null,
      source_poll_id: null,
      event_version: 1,
      created_by: null,
      confirmed_by: null,
      confirmed_at: null,
      cancelled_by: null,
      cancelled_at: null,
      created_at: '2026-12-06T10:00:00Z',
      updated_at: '2026-12-06T10:00:00Z',
    } satisfies BandEvent;

    const html = buildItineraryPrintHtml({
      bandName: 'Marcelo',
      event: fakeEvent,
      activities: [],
      participants,
      drivers,
      vehicles,
    });
    expect(html).toContain('Belgrade → Zagreb');
    expect(html).toContain('Bring passports and ATA Carnet papers!');
    expect(html).toContain('Guest technician');
  });
});
