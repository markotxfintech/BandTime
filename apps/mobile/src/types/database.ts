// BandTime Phase 1 Database Domain Types (aligned with supabase/migrations/0001-0004)

export type BandRole = 'owner' | 'admin' | 'member';
export type MembershipStatus = 'active' | 'inactive' | 'left' | 'removed';
export type InvitationType = 'email' | 'link';
export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'expired' | 'revoked';
export type PrivacyVisibility = 'private' | 'band_admins' | 'band_members';
export type TimeFormatPref = '12h' | '24h';
export type WeightUnitPref = 'kg' | 'lb';
export type ThemePref = 'system' | 'light' | 'dark';

export interface Profile {
  id: string;
  first_name: string;
  last_name: string;
  nickname: string | null;
  avatar_path: string | null;
  instruments: string[];
  profile_completed: boolean;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserPrivateContacts {
  user_id: string;
  email: string;
  phone: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  updated_at: string;
}

export interface UserPreferences {
  user_id: string;
  time_zone: string;
  time_format: TimeFormatPref;
  date_format: string;
  weight_unit: WeightUnitPref;
  default_currency: string;
  theme: ThemePref;
  locale: string;
  travel_buffer_minutes: number;
  active_band_id: string | null;
  updated_at: string;
}

export interface UserPrivacySettings {
  user_id: string;
  email_visibility: PrivacyVisibility;
  phone_visibility: PrivacyVisibility;
  address_visibility: PrivacyVisibility;
  city_country_visibility: PrivacyVisibility;
  share_cross_band_conflict_indicator: boolean;
  updated_at: string;
}

export interface Band {
  id: string;
  name: string;
  color_hex: string;
  default_time_zone: string;
  logo_path: string | null;
  genres: string[];
  description: string | null;
  home_city: string | null;
  home_country: string | null;
  default_rehearsal_location: string | null;
  instagram_url?: string | null;
  website_url?: string | null;
  google_drive_url?: string | null;
  avatar_url?: string | null;
  gallery_urls?: string[] | null;
  allow_member_file_uploads?: boolean;
  created_by: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BandMembershipSummary {
  member_id: string;
  band_id: string;
  role: BandRole;
  status: MembershipStatus;
  musical_roles: string[];
  band: Band;
}

export type MemberTier = 'permanent' | 'reserve';

export interface BandDirectoryMember {
  member_id: string;
  user_id: string;
  role: BandRole;
  status: MembershipStatus;
  member_tier: MemberTier;
  musical_roles: string[];
  joined_at: string;
  first_name: string;
  last_name: string;
  nickname: string | null;
  avatar_path: string | null;
  profile_instruments: string[];
  band_instruments: string[];
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
}

export interface BandInvitation {
  id: string;
  band_id: string;
  invitation_type: InvitationType;
  invited_email: string | null;
  status: InvitationStatus;
  max_uses: number | null;
  use_count: number;
  expires_at: string;
  invited_by: string | null;
  created_at: string;
}

// =========================================================================
// Phase 2 — Events, Proposals, Polls, Personal Calendar & Conflicts
// =========================================================================

export type EventType =
  | 'rehearsal'
  | 'concert_gig'
  | 'soundcheck'
  | 'meeting'
  | 'recording_session'
  | 'travel'
  | 'other';
export type EventStatus = 'draft' | 'tentative' | 'confirmed' | 'completed' | 'cancelled';
export type RsvpStatus = 'going' | 'maybe' | 'not_going' | 'no_response';
export type ProposalStatus = 'pending' | 'approved' | 'converted_to_poll' | 'declined';
export type PersonalEventCategory = 'work' | 'travel' | 'holiday' | 'personal' | 'other';

export type PollType = 'date_time' | 'location' | 'event_option' | 'general' | 'song_selection';
export type PollVotingMode = 'availability' | 'single_choice' | 'multi_choice';
export type PollStatus = 'draft' | 'open' | 'closed' | 'resolved' | 'cancelled';
export type PollResultsVisibility = 'live' | 'after_vote' | 'after_close';
export type AvailabilityVote = 'preferred' | 'available' | 'maybe' | 'unavailable';

export type ConflictKind = 'overlap' | 'travel_buffer';
export type ConflictSeverity = 'high' | 'medium' | 'low';
export type ScheduleItemType = 'event' | 'personal_event' | 'poll_option';

export interface BandEvent {
  id: string;
  band_id: string;
  title: string;
  event_type: EventType;
  status: EventStatus;
  start_at: string;
  end_at: string;
  time_zone: string;
  location_name: string | null;
  location_address: string | null;
  location_map_url: string | null;
  departure_city: string | null;
  destination_city: string | null;
  logistics_notes: string | null;
  description: string | null;
  source_poll_id: string | null;
  event_version: number;
  created_by: string | null;
  confirmed_by: string | null;
  confirmed_at: string | null;
  cancelled_by: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

export type ItineraryActivityType =
  | 'assembly'
  | 'departure'
  | 'travel'
  | 'accommodation'
  | 'soundcheck'
  | 'meal'
  | 'concert'
  | 'return_departure'
  | 'arrival'
  | 'other';

export type ItineraryTimeType = 'fixed' | 'window';
export type ItineraryParticipationScope = 'all' | 'selected';
export type EventVehicleType = 'car' | 'van' | 'minibus' | 'bus' | 'truck' | 'other';
export type TravelArrangementMode = 'vehicle' | 'own' | 'other' | 'unassigned';
export type TravelDirection = 'outbound' | 'return';

export interface EventParticipant {
  id: string;
  band_id: string;
  event_id: string;
  user_id: string | null;
  guest_full_name?: string | null;
  event_role?: string | null;
  event_phone?: string | null;
  outbound_mode?: TravelArrangementMode;
  outbound_vehicle_id?: string | null;
  outbound_notes?: string | null;
  return_mode?: TravelArrangementMode;
  return_vehicle_id?: string | null;
  return_notes?: string | null;
  is_required: boolean;
  rsvp_status: RsvpStatus;
  rsvp_note: string | null;
  rsvp_updated_at: string | null;
  rsvp_reset_at: string | null;
  profile?: {
    first_name: string;
    last_name: string;
    nickname: string | null;
    instruments?: string[];
  } | null;
}

export interface EventItineraryActivity {
  id: string;
  band_id: string;
  event_id: string;
  activity_type: ItineraryActivityType;
  name: string;
  location_name: string | null;
  address: string | null;
  google_maps_url: string | null;
  activity_date: string; // YYYY-MM-DD
  time_type: ItineraryTimeType;
  fixed_time: string | null; // HH:mm
  window_from: string | null; // HH:mm
  window_to: string | null; // HH:mm
  end_date: string | null; // YYYY-MM-DD (window only)
  notes: string | null;
  participation_scope: ItineraryParticipationScope;
  participant_ids?: string[];
  created_at: string;
  updated_at: string;
}

export interface EventDriver {
  id: string;
  band_id: string;
  event_id: string;
  full_name: string;
  phone: string;
  participant_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface EventVehicle {
  id: string;
  band_id: string;
  event_id: string;
  vehicle_type: EventVehicleType;
  registration: string;
  make_model: string | null;
  driver_ids?: string[];
  created_at: string;
  updated_at: string;
}

export interface EventProposal {
  id: string;
  band_id: string;
  proposed_by: string;
  title: string;
  event_type: EventType;
  proposed_start_at: string;
  proposed_end_at: string;
  time_zone: string;
  location_name: string | null;
  notes: string | null;
  status: ProposalStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  resulting_event_id: string | null;
  resulting_poll_id: string | null;
  created_at: string;
}

export interface Poll {
  id: string;
  band_id: string;
  title: string;
  description: string | null;
  poll_type: PollType;
  voting_mode: PollVotingMode;
  status: PollStatus;
  target_all_members: boolean;
  min_attendance: number | null;
  allow_vote_changes: boolean;
  results_visibility: PollResultsVisibility;
  deadline_at: string | null;
  linked_event_id: string | null;
  resolved_option_id: string | null;
  resolved_event_id: string | null;
  opened_at: string | null;
  closed_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PollOption {
  id: string;
  band_id: string;
  poll_id: string;
  sort_order: number;
  label: string;
  start_at: string | null;
  end_at: string | null;
  time_zone: string | null;
  location_name: string | null;
  location_address: string | null;
  location_map_url: string | null;
}

export interface PollVote {
  id: string;
  band_id: string;
  poll_id: string;
  option_id: string;
  participant_id: string;
  user_id: string;
  availability: AvailabilityVote | null;
  weight: number;
  updated_at: string;
}

export interface PollRecommendation {
  option_id: string;
  label: string;
  start_at: string | null;
  end_at: string | null;
  time_zone: string | null;
  location_name: string | null;
  sort_order: number;
  results_hidden: boolean;
  total_participants: number;
  responded_participants: number;
  available_count: number | null;
  maybe_count: number | null;
  unavailable_count: number | null;
  pending_count: number | null;
  score: number | null;
  is_eligible: boolean | null;
  known_permitted_conflict_count: number | null;
  is_preliminary: boolean | null;
  is_tied: boolean | null;
  has_eligible_option: boolean | null;
  unmet_requirements: string[];
  rank_order: number;
}

export interface PersonalEvent {
  id: string;
  user_id: string;
  title: string;
  category: PersonalEventCategory;
  start_at: string;
  end_at: string;
  time_zone: string;
  is_busy: boolean;
  notes: string | null;
  created_at: string;
}

export interface UserConflict {
  id: string;
  user_id: string;
  conflict_kind: ConflictKind;
  severity: ConflictSeverity;
  item_a_type: ScheduleItemType;
  item_a_id: string;
  item_b_type: ScheduleItemType;
  item_b_id: string;
  overlap_start_at: string | null;
  overlap_end_at: string | null;
  gap_minutes: number | null;
  updated_at: string;
}

export interface UnifiedCalendarItem {
  item_type: ScheduleItemType;
  item_id: string;
  band_id: string | null;
  band_name: string;
  band_color_hex: string;
  title: string;
  subtitle: string | null;
  status: string;
  event_type: string;
  rsvp_status: string | null;
  rsvp_note: string | null;
  start_at: string;
  end_at: string;
  time_zone: string;
  location_name: string | null;
  is_busy: boolean;
  poll_id: string | null;
  has_conflict: boolean;
  highest_conflict_severity: ConflictSeverity | null;
}

// =========================================================================
// Phase 3 — Messaging, Notifications, Preferences & Device Tokens
// =========================================================================

export type ConversationType = 'general' | 'announcements' | 'event_discussion' | 'system';
export type NotificationPriority = 'high' | 'normal';
export type DevicePlatform = 'ios' | 'android';

export interface ConversationSummary {
  conversation_id: string;
  band_id: string;
  conversation_type: ConversationType;
  event_id: string | null;
  title: string | null;
  unread_count: number;
  last_message_body: string | null;
  last_message_at: string | null;
}

export interface MessageReaction {
  message_id: string;
  user_id: string;
  emoji: string;
}

export interface ChatMessage {
  id: string;
  band_id: string;
  conversation_id: string;
  sender_id: string | null;
  body: string | null;
  reply_to_message_id: string | null;
  is_pinned: boolean;
  pinned_by: string | null;
  pinned_at: string | null;
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
  sender?: {
    first_name: string;
    last_name: string;
    nickname: string | null;
  } | null;
  reactions?: MessageReaction[];
}

export interface AppNotification {
  id: string;
  user_id: string;
  band_id: string | null;
  priority: NotificationPriority;
  category: string;
  title: string;
  body: string;
  entity_type: string | null;
  entity_id: string | null;
  deep_link: string | null;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPreferences {
  id: string;
  user_id: string;
  band_id: string | null;
  push_enabled: boolean;
  chat_muted: boolean;
  critical_alerts_enabled: boolean;
  poll_notifications_enabled: boolean;
  event_notifications_enabled: boolean;
  setlist_notifications_enabled: boolean;
  equipment_notifications_enabled: boolean;
  default_reminder_offsets: number[];
  updated_at: string;
}

// =========================================================================
// Phase 4 — Equipment, Multi-Band Sharing, Songs, Setlists & Rehearsal Studios
// =========================================================================

export type EquipmentCategory =
  | 'instruments'
  | 'amplifiers'
  | 'audio_equipment'
  | 'effects'
  | 'accessories'
  | 'lighting'
  | 'other';
export type EquipmentOwnershipType = 'personal' | 'band';
export type EquipmentCondition = 'new' | 'excellent' | 'good' | 'fair' | 'needs_repair';
export type SongRehearsalStatus = 'new' | 'in_practice' | 'ready' | 'archived';
export type SetlistType = 'rehearsal' | 'concert' | 'other';
export type SetlistItemType = 'song' | 'break';
export type SetlistSection = 'main' | 'encore';
export type StudioSource = 'osm' | 'overture' | 'community';

export interface BandEquipmentItem {
  equipment_id: string;
  ownership_type: EquipmentOwnershipType;
  owner_user_id: string | null;
  owner_display_name: string;
  name: string;
  category: EquipmentCategory;
  quantity: number;
  has_serial_number: boolean;
  brand: string | null;
  model: string | null;
  color: string | null;
  weight_kg: number | null;
  condition: EquipmentCondition | null;
  storage_location: string | null;
  photo_path: string | null;
  notes: string | null;
  serial_number: string | null;
  purchase_price: number | null;
  estimated_value: number | null;
  currency: string | null;
  invoice_attachment_id: string | null;
}

export interface EquipmentValuationRow {
  currency: string | null;
  total_estimated_value: number | null;
  total_purchase_price: number | null;
  valued_item_count: number | null;
  missing_value_count: number;
  total_weight_kg: number;
  missing_weight_count: number;
}

export interface SongReferenceLink {
  platform: 'spotify' | 'tidal' | 'youtube' | 'apple_music' | 'other';
  url: string;
  label?: string;
}

export type SongOwnershipType = 'personal' | 'band';

export interface Song {
  id: string;
  /** NULL for personal songs. */
  band_id: string | null;
  ownership_type?: SongOwnershipType;
  owner_user_id?: string | null;
  /** Set on a band's frozen copy of a member's personal song. */
  source_song_id?: string | null;
  copied_at?: string | null;
  /** SuBeato chord chart (see src/subeato/chart.ts). */
  chart?: unknown;
  title: string;
  rehearsal_status: SongRehearsalStatus;
  artist: string | null;
  version_arrangement: string | null;
  duration_seconds: number | null;
  musical_key: string | null;
  tempo_bpm: number | null;
  time_signature: string | null;
  tuning: string | null;
  lead_vocal: string | null;
  lyrics_notes: string | null;
  chord_sheet: string | null;
  reference_links: SongReferenceLink[];
  created_at: string;
  updated_at?: string;
}

export interface Setlist {
  id: string;
  band_id: string;
  name: string;
  description: string | null;
  setlist_type: SetlistType;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SetlistItemWithSong {
  id: string;
  band_id: string;
  setlist_id: string;
  position: number;
  item_type: SetlistItemType;
  section: SetlistSection;
  song_id: string | null;
  is_medley: boolean;
  medley_group_id: string | null;
  medley_name: string | null;
  transition_note: string | null;
  label: string | null;
  duration_seconds: number | null;
  notes: string | null;
  song?: Song | null;
}

export interface RehearsalStudio {
  id: string;
  source: StudioSource;
  external_id: string | null;
  status: 'active' | 'pending_review' | 'archived';
  name: string;
  country_region: string;
  city: string;
  neighborhood: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  map_url: string | null;
  phone: string | null;
  website_url: string | null;
  opening_hours: string | null;
  hourly_rate: number | null;
  currency: string | null;
  room_count: number | null;
  backline_notes: string | null;
  parking_notes: string | null;
  created_by: string | null;
  last_synced_at: string | null;
}


// =========================================================================
// Band File Management & Event File Attachments
// =========================================================================

export type BandFileCategory = 'document' | 'photo' | 'audio' | 'video';
export type BandFileApprovalStatus = 'approved' | 'pending' | 'rejected';

export interface BandFile {
  id: string;
  band_id: string;
  name: string;
  file_category: BandFileCategory;
  file_extension: string;
  mime_type: string;
  file_size_bytes: number | null;
  storage_path: string;
  version: number;
  approval_status: BandFileApprovalStatus;
  uploaded_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}
