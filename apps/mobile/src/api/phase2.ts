// BandTime Phase 2 Typed Supabase API Layer
// Events, RSVP (with Not going notes), Proposals, Polls, Recommendations, Calendar & Conflicts
import { supabase } from '@/lib/supabase';
import { triggerPushDispatch } from '@/lib/pushNotifications';
import type {
  AvailabilityVote,
  BandEvent,
  EventParticipant,
  EventProposal,
  EventStatus,
  EventType,
  PersonalEvent,
  PersonalEventCategory,
  Poll,
  PollOption,
  PollRecommendation,
  PollResultsVisibility,
  PollType,
  PollVote,
  PollVotingMode,
  RsvpStatus,
  UnifiedCalendarItem,
  UserConflict,
} from '@/types/database';

// =========================================================================
// Unified Calendar & Personal Events & Conflicts
// =========================================================================

export async function fetchUnifiedCalendar(params: {
  startAt: string;
  endAt: string;
  bandId?: string | null;
  includeProposed?: boolean;
}): Promise<UnifiedCalendarItem[]> {
  const { data, error } = await supabase.rpc('get_unified_calendar', {
    p_start_at: params.startAt,
    p_end_at: params.endAt,
    p_band_id: params.bandId ?? null,
    p_include_proposed: params.includeProposed ?? true,
  });
  if (error) throw error;
  return (data ?? []) as UnifiedCalendarItem[];
}

export async function fetchUserConflicts(userId: string): Promise<UserConflict[]> {
  const { data, error } = await supabase
    .from('user_conflicts')
    .select('*')
    .eq('user_id', userId)
    .order('severity', { ascending: true });
  if (error) throw error;
  return (data ?? []) as UserConflict[];
}

export async function createPersonalEvent(params: {
  userId: string;
  title: string;
  category: PersonalEventCategory;
  startAt: string;
  endAt: string;
  timeZone: string;
  isBusy: boolean;
  notes?: string;
}): Promise<PersonalEvent> {
  const { data, error } = await supabase
    .from('personal_events')
    .insert({
      user_id: params.userId,
      title: params.title.trim(),
      category: params.category,
      start_at: params.startAt,
      end_at: params.endAt,
      time_zone: params.timeZone,
      is_busy: params.isBusy,
      notes: params.notes?.trim() || null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as PersonalEvent;
}

export async function deletePersonalEvent(eventId: string): Promise<void> {
  const { error } = await supabase.from('personal_events').delete().eq('id', eventId);
  if (error) throw error;
}

// =========================================================================
// Band Events, RSVP & Proposals
// =========================================================================

export async function fetchBandEvents(bandId: string): Promise<BandEvent[]> {
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .eq('band_id', bandId)
    .neq('status', 'cancelled')
    .order('start_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as BandEvent[];
}

export interface GoingUpcomingEventSummary {
  event: BandEvent;
  goingCount: number;
  totalParticipants: number;
  attachedFileCount: number;
}

/**
 * Fetches up to `limit` upcoming non-cancelled band events where `userId` has RSVP'd "going",
 * ordered chronologically by `start_at` ascending (earliest date first).
 */
export async function fetchMyGoingUpcomingBandEvents(
  bandId: string,
  userId: string,
  limit = 3
): Promise<GoingUpcomingEventSummary[]> {
  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('events')
    .select('*, event_participants(user_id, rsvp_status), event_files(file_id)')
    .eq('band_id', bandId)
    .neq('status', 'cancelled')
    .gt('end_at', nowIso)
    .order('start_at', { ascending: true });

  if (error) throw error;

  const rows = (data ?? []) as (BandEvent & {
    event_participants?: { user_id: string | null; rsvp_status: RsvpStatus }[];
    event_files?: { file_id: string }[];
  })[];

  const goingOnly: GoingUpcomingEventSummary[] = [];
  for (const row of rows) {
    const participants = row.event_participants ?? [];
    const myParticipant = participants.find((p) => p.user_id === userId);
    if (myParticipant?.rsvp_status !== 'going') continue;

    const { event_participants: _ignoredP, event_files: eventFiles, ...eventOnly } = row;
    goingOnly.push({
      event: eventOnly as BandEvent,
      goingCount: participants.filter((p) => p.rsvp_status === 'going').length,
      totalParticipants: participants.length,
      attachedFileCount: eventFiles?.length ?? 0,
    });
    if (goingOnly.length >= limit) break;
  }

  return goingOnly;
}

export async function fetchEventDetail(eventId: string): Promise<{
  event: BandEvent;
  participants: EventParticipant[];
}> {
  const { data: event, error: evErr } = await supabase
    .from('events')
    .select('*')
    .eq('id', eventId)
    .single();
  if (evErr) throw evErr;

  const { data: participants, error: pErr } = await supabase
    .from('event_participants')
    .select('*, profile:profiles!event_participants_user_id_fkey(first_name, last_name, nickname)')
    .eq('event_id', eventId)
    .order('is_required', { ascending: false });
  if (pErr) throw pErr;

  return {
    event: event as BandEvent,
    participants: (participants ?? []) as unknown as EventParticipant[],
  };
}

export async function createBandEvent(params: {
  bandId: string;
  title: string;
  eventType: EventType;
  startAt: string;
  endAt: string;
  timeZone: string;
  status?: EventStatus;
  locationName?: string;
  locationAddress?: string;
  description?: string;
  participantUserIds?: string[] | null;
  departureCity?: string;
  destinationCity?: string;
  logisticsNotes?: string;
}): Promise<BandEvent> {
  const { data, error } = await supabase.rpc('create_event', {
    p_band_id: params.bandId,
    p_title: params.title,
    p_event_type: params.eventType,
    p_start_at: params.startAt,
    p_end_at: params.endAt,
    p_time_zone: params.timeZone,
    p_status: params.status ?? 'confirmed',
    p_location_name: params.locationName?.trim() || null,
    p_location_address: params.locationAddress?.trim() || null,
    p_description: params.description?.trim() || null,
    p_participant_user_ids: params.participantUserIds ?? null,
  });
  if (error) throw error;
  const created = data as BandEvent;

  if (
    params.departureCity?.trim() ||
    params.destinationCity?.trim() ||
    params.logisticsNotes?.trim()
  ) {
    const { data: updated, error: updErr } = await supabase
      .from('events')
      .update({
        departure_city: params.departureCity?.trim() || null,
        destination_city: params.destinationCity?.trim() || null,
        logistics_notes: params.logisticsNotes?.trim() || null,
      })
      .eq('id', created.id)
      .select('*')
      .single();
    if (updErr) throw updErr;
    triggerPushDispatch();
    return updated as BandEvent;
  }

  triggerPushDispatch();
  return created;
}

export async function confirmBandEvent(eventId: string): Promise<BandEvent> {
  const { data, error } = await supabase.rpc('confirm_event', { p_event_id: eventId });
  if (error) throw error;
  return data as BandEvent;
}

export async function cancelBandEvent(eventId: string): Promise<BandEvent> {
  const { data, error } = await supabase.rpc('cancel_event', { p_event_id: eventId });
  if (error) throw error;
  return data as BandEvent;
}

export async function setEventRsvp(
  eventId: string,
  rsvpStatus: RsvpStatus,
  rsvpNote?: string | null
): Promise<EventParticipant> {
  const { data, error } = await supabase.rpc('set_event_rsvp', {
    p_event_id: eventId,
    p_rsvp_status: rsvpStatus,
    p_rsvp_note: rsvpNote?.trim() || null,
  });
  if (error) throw error;
  return data as EventParticipant;
}

/**
 * Syncs band member participants for an existing event (admin/owner only).
 * Preserves existing participants' RSVP statuses & notes; inserts newly added members
 * and deletes removed members.
 */
export async function setEventParticipants(params: {
  bandId: string;
  eventId: string;
  userIds: string[];
  invitedBy: string;
}): Promise<void> {
  const { data: existing, error: fetchErr } = await supabase
    .from('event_participants')
    .select('id, user_id')
    .eq('event_id', params.eventId)
    .not('user_id', 'is', null);
  if (fetchErr) throw fetchErr;

  const existingRows = (existing ?? []) as { id: string; user_id: string }[];
  const existingSet = new Set(existingRows.map((r) => r.user_id));
  const nextSet = new Set(params.userIds);

  const toDeleteIds = existingRows
    .filter((r) => !nextSet.has(r.user_id))
    .map((r) => r.id);
  const toInsertUserIds = params.userIds.filter((uid) => !existingSet.has(uid));

  if (toDeleteIds.length > 0) {
    const { error: delErr } = await supabase
      .from('event_participants')
      .delete()
      .in('id', toDeleteIds);
    if (delErr) throw delErr;
  }

  if (toInsertUserIds.length > 0) {
    const rows = toInsertUserIds.map((uid) => ({
      band_id: params.bandId,
      event_id: params.eventId,
      user_id: uid,
      rsvp_status: 'no_response' as const,
      invited_by: params.invitedBy,
    }));
    const { error: insErr } = await supabase.from('event_participants').insert(rows);
    if (insErr) throw insErr;
    triggerPushDispatch();
  }
}

export async function createEventProposal(params: {
  bandId: string;
  proposedBy: string;
  title: string;
  eventType: EventType;
  proposedStartAt: string;
  proposedEndAt: string;
  timeZone: string;
  locationName?: string;
  notes?: string;
}): Promise<EventProposal> {
  const { data, error } = await supabase
    .from('event_proposals')
    .insert({
      band_id: params.bandId,
      proposed_by: params.proposedBy,
      title: params.title.trim(),
      event_type: params.eventType,
      proposed_start_at: params.proposedStartAt,
      proposed_end_at: params.proposedEndAt,
      time_zone: params.timeZone,
      location_name: params.locationName?.trim() || null,
      notes: params.notes?.trim() || null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as EventProposal;
}

export async function fetchBandProposals(bandId: string): Promise<EventProposal[]> {
  const { data, error } = await supabase
    .from('event_proposals')
    .select('*')
    .eq('band_id', bandId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as EventProposal[];
}

export async function reviewEventProposal(
  proposalId: string,
  decision: 'approve' | 'decline'
): Promise<EventProposal> {
  const { data, error } = await supabase.rpc('review_event_proposal', {
    p_proposal_id: proposalId,
    p_decision: decision,
  });
  if (error) throw error;
  return data as EventProposal;
}

export async function approveProposalAsPoll(
  proposal: EventProposal,
  reviewerId: string
): Promise<Poll> {
  const startLabel = new Date(proposal.proposed_start_at).toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const startTime = new Date(proposal.proposed_start_at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const endTime = new Date(proposal.proposed_end_at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const poll = await createPollWithOptions({
    bandId: proposal.band_id,
    createdBy: reviewerId,
    title: proposal.title,
    description: proposal.notes ?? undefined,
    pollType: 'date_time',
    votingMode: 'availability',
    resultsVisibility: 'live',
    allowVoteChanges: true,
    options: [
      {
        label: `${startLabel} • ${startTime}–${endTime}`,
        startAt: proposal.proposed_start_at,
        endAt: proposal.proposed_end_at,
        timeZone: proposal.time_zone,
        locationName: proposal.location_name,
      },
    ],
    publishImmediately: true,
  });

  const { error: updErr } = await supabase
    .from('event_proposals')
    .update({
      status: 'converted_to_poll',
      resulting_poll_id: poll.id,
      reviewed_by: reviewerId,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', proposal.id);
  if (updErr) throw updErr;

  return poll;
}

// =========================================================================
// Structured Polls, Voting, Recommendations & Transactional Resolution
// =========================================================================

export async function fetchBandPolls(bandId: string): Promise<Poll[]> {
  const { data, error } = await supabase
    .from('polls')
    .select('*')
    .eq('band_id', bandId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Poll[];
}

export async function fetchPollDetail(pollId: string): Promise<{
  poll: Poll;
  options: PollOption[];
  myVotes: PollVote[];
}> {
  const { data: poll, error: pollErr } = await supabase
    .from('polls')
    .select('*')
    .eq('id', pollId)
    .single();
  if (pollErr) throw pollErr;

  const { data: options, error: optErr } = await supabase
    .from('poll_options')
    .select('*')
    .eq('poll_id', pollId)
    .order('sort_order', { ascending: true });
  if (optErr) throw optErr;

  const { data: votes, error: voteErr } = await supabase
    .from('poll_votes')
    .select('*')
    .eq('poll_id', pollId);
  if (voteErr) throw voteErr;

  return {
    poll: poll as Poll,
    options: (options ?? []) as PollOption[],
    myVotes: (votes ?? []) as PollVote[],
  };
}

export async function fetchPollRecommendations(pollId: string): Promise<PollRecommendation[]> {
  const { data, error } = await supabase.rpc('get_poll_recommendations', {
    p_poll_id: pollId,
  });
  if (error) throw error;
  return (data ?? []) as PollRecommendation[];
}

export async function createPollWithOptions(params: {
  bandId: string;
  createdBy: string;
  title: string;
  description?: string;
  pollType: PollType;
  votingMode: PollVotingMode;
  minAttendance?: number | null;
  resultsVisibility?: PollResultsVisibility;
  allowVoteChanges?: boolean;
  deadlineAt?: string | null;
  options: Array<{
    label: string;
    startAt?: string | null;
    endAt?: string | null;
    timeZone?: string | null;
    locationName?: string | null;
  }>;
  requiredUserIds?: string[];
  publishImmediately?: boolean;
}): Promise<Poll> {
  const { data: poll, error: pollErr } = await supabase
    .from('polls')
    .insert({
      band_id: params.bandId,
      created_by: params.createdBy,
      title: params.title.trim(),
      description: params.description?.trim() || null,
      poll_type: params.pollType,
      voting_mode: params.votingMode,
      min_attendance: params.minAttendance ?? null,
      results_visibility: params.resultsVisibility ?? 'live',
      allow_vote_changes: params.allowVoteChanges ?? true,
      deadline_at: params.deadlineAt ?? null,
    })
    .select('*')
    .single();
  if (pollErr) throw pollErr;

  const optionRows = params.options.map((opt, idx) => ({
    band_id: params.bandId,
    poll_id: poll.id,
    sort_order: idx,
    label: opt.label.trim(),
    start_at: opt.startAt ?? null,
    end_at: opt.endAt ?? null,
    time_zone: opt.timeZone ?? null,
    location_name: opt.locationName?.trim() || null,
  }));

  const { error: optErr } = await supabase.from('poll_options').insert(optionRows);
  if (optErr) throw optErr;

  if (params.publishImmediately) {
    return publishBandPoll(poll.id, null, params.requiredUserIds ?? []);
  }

  return poll as Poll;
}

export async function publishBandPoll(
  pollId: string,
  participantIds: string[] | null = null,
  requiredUserIds: string[] = []
): Promise<Poll> {
  const { data, error } = await supabase.rpc('publish_poll', {
    p_poll_id: pollId,
    p_participant_ids: participantIds,
    p_required_user_ids: requiredUserIds,
  });
  if (error) throw error;
  triggerPushDispatch();
  return data as Poll;
}

/**
 * Fetches all open polls across the user's bands where the user is an active participant
 * and has NOT submitted any vote yet (used for 3-hour unanswered poll local reminders).
 */
export async function fetchMyUnansweredOpenPolls(userId: string): Promise<
  Array<{ pollId: string; bandId: string; title: string; bandName: string | null }>
> {
  const { data: openPolls, error: pollErr } = await supabase
    .from('polls')
    .select('id, band_id, title, band:bands(name)')
    .eq('status', 'open');
  if (pollErr) throw pollErr;

  const rows = (openPolls ?? []) as unknown as Array<{
    id: string;
    band_id: string;
    title: string;
    band: { name: string } | null;
  }>;
  if (rows.length === 0) return [];

  const pollIds = rows.map((r) => r.id);
  const { data: myVotes, error: voteErr } = await supabase
    .from('poll_votes')
    .select('poll_id')
    .eq('user_id', userId)
    .in('poll_id', pollIds);
  if (voteErr) throw voteErr;

  const votedPollIds = new Set(((myVotes ?? []) as { poll_id: string }[]).map((v) => v.poll_id));
  return rows
    .filter((r) => !votedPollIds.has(r.id))
    .map((r) => ({
      pollId: r.id,
      bandId: r.band_id,
      title: r.title,
      bandName: r.band?.name ?? null,
    }));
}

export async function submitPollVote(params: {
  pollId: string;
  optionId: string;
  availability?: AvailabilityVote | null;
}): Promise<PollVote> {
  const { data, error } = await supabase.rpc('submit_poll_vote', {
    p_poll_id: params.pollId,
    p_option_id: params.optionId,
    p_availability: params.availability ?? null,
  });
  if (error) throw error;
  return data as PollVote;
}

export async function closeBandPoll(pollId: string): Promise<Poll> {
  const { data, error } = await supabase.rpc('close_poll', { p_poll_id: pollId });
  if (error) throw error;
  return data as Poll;
}

export async function resolveBandPoll(params: {
  pollId: string;
  optionId: string;
  idempotencyKey?: string;
  overrideIneligible?: boolean;
}): Promise<{
  poll_id: string;
  resolved_option_id: string;
  resolved_event_id: string | null;
  already_resolved: boolean;
}> {
  const { data, error } = await supabase.rpc('resolve_poll', {
    p_poll_id: params.pollId,
    p_option_id: params.optionId,
    p_idempotency_key: params.idempotencyKey ?? null,
    p_override_ineligible: params.overrideIneligible ?? false,
  });
  if (error) throw error;
  const rows = data as Array<{
    poll_id: string;
    resolved_option_id: string;
    resolved_event_id: string | null;
    already_resolved: boolean;
  }>;
  const first = rows[0];
  if (!first) throw new Error('Poll resolution returned no result');
  return first;
}
