import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  LayoutAnimation,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import { Gesture, GestureDetector, ScrollView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  XCircle,
} from 'lucide-react-native';
import { BandFileIcon } from '@/components/BandTimeIcons';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { Button } from '@/components/Button';
import { SwipeCalendarEventCard } from '@/components/SwipeCalendarEventCard';
import {
  deletePersonalEvent,
  fetchUnifiedCalendar,
  fetchUserConflicts,
  setEventRsvp,
} from '@/api/phase2';
import { fetchEventFileCounts } from '@/api/files';
import { queryKeys } from '@/lib/queryKeys';
import {
  buildMonthGrid,
  buildWeekStrip,
  computeWeekMultiDaySpans,
  formatShortDate,
  formatTimeRange,
  groupCalendarItemsByDay,
  isMultiDayCalendarItem,
  toDateKey,
  type CalendarDayCell,
} from '@/lib/scheduling';
import { primitives, radii, spacing } from '@/theme/tokens';
import type { RsvpStatus, UnifiedCalendarItem } from '@/types/database';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type ScopeFilter = 'all' | 'selected_band' | 'personal';
type StatusFilter = 'all' | 'going' | 'maybe' | 'not_going' | 'proposals';
const SHORT_WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

const STATUS_FILTER_OPTIONS: ReadonlyArray<{
  key: StatusFilter;
  label: string;
  activeBg: string;
  activeBorder: string;
  activeText: string;
}> = [
  {
    key: 'all',
    label: 'All',
    activeBg: primitives.cyan900,
    activeBorder: primitives.cyan500,
    activeText: primitives.cyan300,
  },
  {
    key: 'going',
    label: 'Going',
    activeBg: primitives.emerald900,
    activeBorder: primitives.emerald500,
    activeText: primitives.emerald400,
  },
  {
    key: 'maybe',
    label: 'Maybe',
    activeBg: primitives.amber900,
    activeBorder: primitives.amber500,
    activeText: primitives.amber400,
  },
  {
    key: 'not_going',
    label: 'Not going',
    activeBg: primitives.coral900,
    activeBorder: primitives.coral500,
    activeText: primitives.coral400,
  },
  {
    key: 'proposals',
    label: 'Proposals',
    activeBg: primitives.violet900,
    activeBorder: primitives.violet400,
    activeText: primitives.violet300,
  },
];

export default function CalendarScreen() {
  const { colors } = useTheme();
  const { t, tr, language } = useI18n();
  const { user, bands, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const shortWeekdays = useMemo(
    () => (language === 'sr' ? ['P', 'U', 'S', 'Č', 'P', 'S', 'N'] : SHORT_WEEKDAYS),
    [language]
  );

  const statusFilterOptions = useMemo(
    () =>
      STATUS_FILTER_OPTIONS.map((opt) => ({
        ...opt,
        label:
          opt.key === 'all'
            ? tr('All', 'Sve')
            : opt.key === 'going'
            ? tr('Going', 'Dolazim')
            : opt.key === 'maybe'
            ? tr('Maybe', 'Možda')
            : opt.key === 'not_going'
            ? tr('Not going', 'Ne dolazim')
            : tr('Proposals', 'Predlozi'),
      })),
    [tr]
  );

  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => toDateKey(new Date()));
  const [expandedMonth, setExpandedMonth] = useState(false);
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const monthYearLabel = useMemo(
    () => anchorDate.toLocaleDateString([], { month: 'long', year: 'numeric' }),
    [anchorDate]
  );

  const cellRows = useMemo(() => {
    const flat: CalendarDayCell[] = expandedMonth
      ? buildMonthGrid(anchorDate.getFullYear(), anchorDate.getMonth())
      : buildWeekStrip(anchorDate);
    const rows: CalendarDayCell[][] = [];
    for (let i = 0; i < flat.length; i += 7) {
      rows.push(flat.slice(i, i + 7));
    }
    return rows;
  }, [anchorDate, expandedMonth]);

  const { rangeStartIso, rangeEndIso } = useMemo(() => {
    const start = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
    start.setDate(start.getDate() - 10);
    const end = new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 1);
    end.setDate(end.getDate() + 14);
    return { rangeStartIso: start.toISOString(), rangeEndIso: end.toISOString() };
  }, [anchorDate]);

  const filterBandId = scope === 'selected_band' ? activeBandId : null;

  const {
    data: rawItems = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: userId
      ? queryKeys.unifiedCalendarRange(
          userId,
          rangeStartIso,
          rangeEndIso,
          filterBandId,
          true
        )
      : ['anon', 'calendar'],
    queryFn: () =>
      fetchUnifiedCalendar({
        startAt: rangeStartIso,
        endAt: rangeEndIso,
        bandId: filterBandId,
        includeProposed: true,
      }),
    enabled: Boolean(userId),
  });

  const { data: conflicts = [] } = useQuery({
    queryKey: userId ? queryKeys.userConflicts(userId) : ['anon', 'conflicts'],
    queryFn: () => fetchUserConflicts(userId!),
    enabled: Boolean(userId),
  });

  const calendarEventIds = useMemo(
    () =>
      rawItems
        .filter((it) => it.item_type === 'event')
        .map((it) => it.item_id)
        .sort(),
    [rawItems]
  );

  const { data: eventFileCounts = {} } = useQuery({
    queryKey: ['calendar-event-file-counts', calendarEventIds.join(',')],
    queryFn: () => fetchEventFileCounts(calendarEventIds),
    enabled: Boolean(userId && calendarEventIds.length > 0),
  });

  const deletePersonalMutation = useMutation({
    mutationFn: (id: string) => deletePersonalEvent(id),
    onSuccess: () => {
      if (userId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.unifiedCalendar(userId) });
        queryClient.invalidateQueries({ queryKey: queryKeys.userConflicts(userId) });
      }
    },
  });

  const quickRsvpMutation = useMutation({
    mutationFn: ({ eventId, status }: { eventId: string; status: RsvpStatus }) =>
      setEventRsvp(eventId, status, null),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['event-detail'] });
      if (userId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.userRoot(userId) });
      }
    },
    onError: (err: Error) => Alert.alert(tr('Could not update attendance', 'Nije moguće ažurirati dolazak'), err.message),
  });

  const visibleItems = useMemo(() => {
    let items = rawItems;
    if (scope === 'personal') {
      items = items.filter((item) => item.item_type === 'personal_event');
    }
    if (statusFilter === 'going') {
      items = items.filter(
        (item) => item.item_type === 'event' && item.rsvp_status === 'going'
      );
    } else if (statusFilter === 'maybe') {
      items = items.filter(
        (item) => item.item_type === 'event' && item.rsvp_status === 'maybe'
      );
    } else if (statusFilter === 'not_going') {
      items = items.filter(
        (item) => item.item_type === 'event' && item.rsvp_status === 'not_going'
      );
    } else if (statusFilter === 'proposals') {
      items = items.filter((item) => item.item_type === 'poll_option');
    }
    return items;
  }, [rawItems, scope, statusFilter]);

  const itemsByDay = useMemo(() => groupCalendarItemsByDay(visibleItems), [visibleItems]);
  const selectedDayItems = itemsByDay[selectedDateKey] ?? [];
  const upcomingItems = useMemo(
    () =>
      visibleItems
        .filter((i) => new Date(i.end_at).getTime() >= Date.now())
        .slice(0, 20),
    [visibleItems]
  );

  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';

  const bandColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const b of bands) map[b.band_id] = b.band.color_hex;
    return map;
  }, [bands]);

  const toggleExpandMonth = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedMonth((prev) => !prev);
  };

  const shiftRange = useCallback(
    (delta: number) => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      setAnchorDate((prev) => {
        if (expandedMonth) {
          return new Date(prev.getFullYear(), prev.getMonth() + delta, 1);
        }
        const next = new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + delta * 7);
        setSelectedDateKey(toDateKey(next));
        return next;
      });
    },
    [expandedMonth]
  );

  const calendarSwipeGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-24, 24])
        .failOffsetY([-18, 18])
        .runOnJS(true)
        .onEnd((e) => {
          if (e.translationX <= -40 || e.velocityX <= -400) {
            shiftRange(1);
          } else if (e.translationX >= 40 || e.velocityX >= 400) {
            shiftRange(-1);
          }
        }),
    [shiftRange]
  );

  const getItemColor = (item: UnifiedCalendarItem) => {
    if (item.item_type === 'personal_event') return colors.textMuted;
    if (item.item_type === 'poll_option') return primitives.violet400;
    if (item.band_id && bandColorMap[item.band_id]) return bandColorMap[item.band_id];
    return colors.brandPrimary;
  };

  const todayDateKey = useMemo(() => toDateKey(new Date()), []);

  const conflictDateKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const c of conflicts) {
      if (c.overlap_start_at) {
        const d = new Date(c.overlap_start_at);
        if (!Number.isNaN(d.getTime())) keys.add(toDateKey(d));
      }
    }
    for (const item of rawItems) {
      if (!item.has_conflict) continue;
      const start = new Date(item.start_at);
      const end = new Date(item.end_at);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;
      const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
      let guard = 0;
      while (cursor <= endDay && guard < 31) {
        keys.add(toDateKey(cursor));
        cursor.setDate(cursor.getDate() + 1);
        guard++;
      }
    }
    return Array.from(keys).sort();
  }, [conflicts, rawItems]);

  const conflictDateKeySet = useMemo(() => new Set(conflictDateKeys), [conflictDateKeys]);

  const formatDateKeyShort = (dateKey: string) => {
    const [y, m, d] = dateKey.split('-').map(Number);
    if (!y || !m || !d) return dateKey;
    return new Date(y, m - 1, d).toLocaleDateString([], {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  };

  const jumpToDateKey = (dateKey: string) => {
    const [y, m, d] = dateKey.split('-').map(Number);
    if (!y || !m || !d) return;
    setSelectedDateKey(dateKey);
    setAnchorDate(new Date(y, m - 1, d));
  };
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = async () => {
    if (!userId) return;
    setRefreshing(true);
    try {
      await Promise.all([
        refetch(),
        queryClient.refetchQueries({ queryKey: queryKeys.userConflicts(userId) }),
        queryClient.refetchQueries({ queryKey: queryKeys.notifications(userId) }),
      ]);
    } finally {
      setRefreshing(false);
    }
  };
  const isPastItem = (item: UnifiedCalendarItem) =>
    toDateKey(new Date(item.end_at)) < todayDateKey;

  const renderWeekSpanBars = (row: CalendarDayCell[], rowKey: string) => {
    const spans = computeWeekMultiDaySpans(row, visibleItems, 2);
    if (spans.length === 0) return null;
    const laneCount = Math.max(...spans.map((s) => s.lane)) + 1;
    const LANE_H = 3.5;
    const LANE_GAP = 2.5;
    const totalH = laneCount * LANE_H + (laneCount - 1) * LANE_GAP;

    return (
      <View style={[styles.spanTrack, { height: totalH }]} pointerEvents="none">
        {spans.map((span) => {
          const leftPct = (span.startCol / 7) * 100;
          const widthPct = ((span.endCol - span.startCol + 1) / 7) * 100;
          const pastSpan = isPastItem(span.item);
          const barColor = pastSpan ? primitives.neutral600 : getItemColor(span.item);
          return (
            <View
              key={`${rowKey}-span-${span.item.item_id}-${span.lane}`}
              style={{
                position: 'absolute',
                top: span.lane * (LANE_H + LANE_GAP),
                left: `${leftPct}%`,
                width: `${widthPct}%`,
                height: LANE_H,
                paddingLeft: span.continuesLeft ? 0 : 6,
                paddingRight: span.continuesRight ? 0 : 6,
              }}
            >
              <View
                style={{
                  flex: 1,
                  backgroundColor: barColor,
                  borderTopLeftRadius: span.continuesLeft ? 0 : 999,
                  borderBottomLeftRadius: span.continuesLeft ? 0 : 999,
                  borderTopRightRadius: span.continuesRight ? 0 : 999,
                  borderBottomRightRadius: span.continuesRight ? 0 : 999,
                  opacity: 0.95,
                }}
              />
            </View>
          );
        })}
      </View>
    );
  };

  const openItem = (item: UnifiedCalendarItem) => {
    if (item.item_type === 'event') {
      router.push(`/event/${item.item_id}`);
    } else if (item.item_type === 'poll_option' && item.poll_id) {
      router.push(`/poll/${item.poll_id}`);
    } else if (item.item_type === 'personal_event') {
      Alert.alert(item.title, tr('Private busy period visible only to you.', 'Privatno zauzeće vidljivo samo tebi.'), [
        { text: tr('Close', 'Zatvori'), style: 'cancel' },
        {
          text: tr('Delete busy block', 'Obriši zauzeće'),
          style: 'destructive',
          onPress: () => deletePersonalMutation.mutate(item.item_id),
        },
      ]);
    }
  };

  const selectedDateDisplay = useMemo(() => {
    const parts = selectedDateKey.split('-').map(Number);
    const [y, m, day] = parts;
    if (!y || !m || !day) return selectedDateKey;
    const d = new Date(y, m - 1, day);
    return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  }, [selectedDateKey]);

  const renderItemCard = (item: UnifiedCalendarItem, showDate: boolean, keyPrefix: string) => {
    const isPast = isPastItem(item);
    const accent = isPast ? primitives.neutral600 : getItemColor(item);
    const isBandEvent = item.item_type === 'event';
    const isAccepted = isBandEvent && item.rsvp_status === 'going';
    const isMaybe = isBandEvent && item.rsvp_status === 'maybe';
    const isRejected = isBandEvent && item.rsvp_status === 'not_going';
    const rsvpPretty =
      item.rsvp_status === 'going'
        ? tr('Going', 'Dolazim')
        : item.rsvp_status === 'not_going'
        ? tr('Not coming', 'Ne dolazim')
        : item.rsvp_status === 'maybe'
        ? tr('Maybe', 'Možda')
        : item.rsvp_status === 'no_response'
        ? tr('Pending', 'Na čekanju')
        : null;
    const statusText = isPast
      ? `${tr('Past', 'Prošlo')}${rsvpPretty ? ` • ${rsvpPretty}` : ''}`
      : item.item_type === 'poll_option'
      ? tr('Proposed • Vote open', 'Predloženo • Glasanje otvoreno')
      : item.item_type === 'personal_event'
      ? tr('Private busy block', 'Lično zauzeće')
      : `${item.status === 'confirmed' ? tr('Confirmed', 'Potvrđeno') : tr('Tentative', 'Okvirno')}${
          rsvpPretty ? ` • ${rsvpPretty}` : ''
        }`;
    const statusColor = isPast
      ? colors.textMuted
      : item.item_type === 'poll_option'
      ? colors.brandSecondary
      : item.has_conflict
      ? primitives.coral400
      : isRejected
      ? primitives.coral400
      : isAccepted
      ? primitives.emerald400
      : primitives.amber400;

    const isParticipant = isBandEvent && item.rsvp_status !== null;

    return (
      <SwipeCalendarEventCard
        key={`${keyPrefix}-${item.item_type}-${item.item_id}`}
        enabled={isParticipant && !isPast}
        onGoing={() => quickRsvpMutation.mutate({ eventId: item.item_id, status: 'going' })}
        onNotComing={() =>
          quickRsvpMutation.mutate({ eventId: item.item_id, status: 'not_going' })
        }
      >
        <Pressable
          onPress={() => openItem(item)}
          style={[
            styles.eventCard,
            {
              backgroundColor: isPast ? '#1A1826' : isRejected ? '#191626' : colors.bgSurface,
              borderColor: isPast
                ? colors.borderSubtle
                : item.has_conflict
                ? primitives.coral500
                : isAccepted
                ? 'rgba(44, 229, 155, 0.45)'
                : isRejected
                ? 'rgba(255, 77, 109, 0.35)'
                : colors.borderSubtle,
              borderWidth: !isPast && item.has_conflict ? 1.25 : 1,
            },
          ]}
        >
          <View
            style={[
              styles.eventAccentBar,
              {
                backgroundColor: isPast
                  ? primitives.neutral600
                  : isRejected
                  ? primitives.coral500
                  : accent,
                opacity: isPast || isRejected ? 0.5 : 1,
              },
            ]}
          />
          <View style={{ flex: 1, gap: 3, opacity: isPast ? 0.58 : isRejected ? 0.72 : 1 }}>
            <View style={styles.eventCardTopRow}>
              <Text
                style={{
                  color: isPast ? colors.textMuted : accent,
                  fontSize: 11,
                  fontWeight: '700',
                  flex: 1,
                }}
                numberOfLines={1}
              >
                {item.band_name ?? (item.item_type === 'personal_event' ? tr('Personal', 'Lično') : tr('Band', 'Bend'))}
              </Text>
              {isBandEvent && (eventFileCounts[item.item_id] ?? 0) > 0 ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: radii.md,
                    backgroundColor: isPast ? colors.bgElevated : 'rgba(232, 225, 56, 0.14)',
                    borderWidth: 1,
                    borderColor: isPast ? colors.borderSubtle : 'rgba(232, 225, 56, 0.4)',
                  }}
                >
                  <BandFileIcon size={22} color={isPast ? colors.textMuted : primitives.yellow500} />
                  {(eventFileCounts[item.item_id] ?? 0) > 1 ? (
                    <Text
                      style={{
                        color: isPast ? colors.textMuted : primitives.yellow500,
                        fontSize: 12,
                        fontWeight: '800',
                      }}
                    >
                      {eventFileCounts[item.item_id]}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              {isPast ? (
                <View
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: radii.full,
                    backgroundColor: colors.bgElevated,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                  }}
                >
                  <Text style={{ color: colors.textMuted, fontSize: 10.5, fontWeight: '700' }}>
                    {tr('Past', 'Prošlo')}
                  </Text>
                </View>
              ) : item.has_conflict ? (
                <View style={styles.conflictPill}>
                  <Text style={styles.conflictPillText}>{tr('Schedule conflict', 'Konflikt termina')}</Text>
                </View>
              ) : isAccepted ? (
                <View style={styles.acceptedPill}>
                  <CheckCircle2 size={13} color={primitives.emerald400} />
                  <Text style={styles.acceptedPillText}>{tr('Going', 'Dolazim')}</Text>
                </View>
              ) : isMaybe ? (
                <View style={styles.maybePill}>
                  <Text style={styles.maybePillText}>{tr('Maybe', 'Možda')}</Text>
                </View>
              ) : isRejected ? (
                <View style={styles.rejectedPill}>
                  <XCircle size={13} color={primitives.coral400} />
                  <Text style={styles.rejectedPillText}>{tr('Not going', 'Ne dolazim')}</Text>
                </View>
              ) : isBandEvent && item.rsvp_status === null ? (
                <View
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: radii.full,
                    backgroundColor: colors.bgElevated,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                  }}
                >
                  <Text style={{ color: colors.textMuted, fontSize: 10.5, fontWeight: '700' }}>
                    {tr('View only', 'Samo pregled')}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text
              style={[
                { color: isPast ? colors.textMuted : colors.textPrimary, fontSize: 16, fontWeight: '700' },
                isRejected && { textDecorationLine: 'line-through', color: colors.textMuted },
              ]}
            >
              {item.title}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>
              {showDate ? `${formatShortDate(item.start_at)} • ` : ''}
              {formatTimeRange(item.start_at, item.end_at)}
              {item.location_name ? ` • ${item.location_name}` : ''}
            </Text>
            <Text style={{ color: statusColor, fontSize: 12, fontWeight: '700', marginTop: 2 }}>
              {statusText}
              {item.has_conflict ? ` • ${tr('Overlap!', 'Preklapanje!')}` : ''}
            </Text>
          </View>
        </Pressable>
      </SwipeCalendarEventCard>
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      {/* Fixed Header matching Figma 03.1: Month nav | + Busy time in upper-right at safe y-height */}
      <View style={styles.fixedHeader}>
        <View style={styles.monthNavGroup}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => shiftRange(-1)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityLabel="Previous period"
            style={styles.navIconBtn}
          >
            <ChevronLeft size={18} color={colors.textMuted} />
          </TouchableOpacity>
          <Text style={[styles.monthTitle, { color: colors.textPrimary }]}>
            {monthYearLabel}
          </Text>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => shiftRange(1)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityLabel="Next period"
            style={styles.navIconBtn}
          >
            <ChevronRight size={18} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          activeOpacity={0.8}
          hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
          onPress={() => router.push('/event/new?mode=personal')}
          style={[
            styles.busyHeaderPill,
            {
              backgroundColor: primitives.cyan900,
              borderColor: 'rgba(70, 187, 202, 0.55)',
            },
          ]}
        >
          <Text style={{ color: primitives.cyan300, fontSize: 13, fontWeight: '700' }}>
            + {tr('Busy time', 'Zauzeto')}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.brandSecondary}
            colors={[colors.brandSecondary]}
          />
        }
      >

        {/* Segmented Control matching Figma 03.1 & 03.2 (solid Magenta active pill) */}
        <View
          style={[
            styles.segmentBar,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          {(
            [
              { key: 'all', label: tr('All bands', 'Svi bendovi') },
              { key: 'selected_band', label: tr('Selected', 'Izabrani') },
              { key: 'personal', label: tr('Personal', 'Lično') },
            ] as const
          ).map((seg) => {
            const active = scope === seg.key;
            return (
              <Pressable
                key={seg.key}
                onPress={() => setScope(seg.key)}
                style={[
                  styles.segmentBtn,
                  active && { backgroundColor: colors.brandPrimary },
                ]}
              >
                <Text
                  style={{
                    color: active ? primitives.white : colors.textMuted,
                    fontSize: 13,
                    fontWeight: '700',
                  }}
                >
                  {seg.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Calendar Card: Week Strip (03.1) or Cyan-Bordered Month Grid (03.2) */}
        <GestureDetector gesture={calendarSwipeGesture}>
          <View
            style={[
              styles.calendarCard,
              {
                backgroundColor: colors.bgSurface,
                borderColor: expandedMonth ? 'rgba(70, 187, 202, 0.7)' : colors.borderSubtle,
                borderWidth: expandedMonth ? 1.25 : 1,
              },
            ]}
          >
          {expandedMonth ? (
            /* 03.2 MONTH GRID */
            <>
              <View style={styles.weekRow}>
                {shortWeekdays.map((day, idx) => (
                  <View key={`${day}-${idx}`} style={styles.weekdayHeaderCell}>
                    <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '600' }}>
                      {day}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={styles.gridRows}>
                {cellRows.map((row, rowIndex) => (
                  <View key={`row-${rowIndex}`} style={styles.weekRowGroup}>
                    <View style={styles.weekRow}>
                      {row.map((cell) => {
                        const dayItems = (itemsByDay[cell.dateKey] ?? []).filter(
                          (item) => !isMultiDayCalendarItem(item)
                        );
                        const isSelected = cell.dateKey === selectedDateKey;
                        const isPastDate = cell.dateKey < todayDateKey;
                        const hasConflictDay = !isPastDate && conflictDateKeySet.has(cell.dateKey);
                        return (
                          <Pressable
                            key={cell.dateKey}
                            onPress={() => {
                              setSelectedDateKey(cell.dateKey);
                              setAnchorDate(cell.date);
                            }}
                            style={[
                              styles.monthDayCell,
                              isSelected
                                ? {
                                    backgroundColor: isPastDate
                                      ? colors.bgInteractive
                                      : primitives.yellow500,
                                  }
                                : cell.isToday
                                ? {
                                    backgroundColor: colors.bgElevated,
                                    borderColor: colors.brandSecondary,
                                    borderWidth: 1.25,
                                  }
                                : null,
                              hasConflictDay
                                ? {
                                    borderColor: primitives.coral500,
                                    borderWidth: 1.5,
                                  }
                                : null,
                            ]}
                          >
                            <Text
                              style={{
                                color: isSelected
                                  ? isPastDate
                                    ? colors.textSecondary
                                    : primitives.neutral950
                                  : isPastDate
                                  ? primitives.neutral600
                                  : cell.inCurrentMonth
                                  ? colors.textPrimary
                                  : colors.borderStrong,
                                fontSize: 13,
                                fontWeight: isSelected || cell.isToday ? '800' : '500',
                              }}
                            >
                              {cell.dayOfMonth}
                            </Text>
                            <View style={styles.dotRow}>
                              {dayItems.slice(0, 3).map((item, idx) => (
                                <View
                                  key={`${cell.dateKey}-dot-${idx}`}
                                  style={[
                                    styles.dot,
                                    {
                                      backgroundColor: isPastDate
                                        ? primitives.neutral600
                                        : isSelected
                                        ? primitives.neutral950
                                        : getItemColor(item),
                                    },
                                  ]}
                                />
                              ))}
                              {dayItems.length > 3 ? (
                                <Text
                                  style={{
                                    fontSize: 8,
                                    fontWeight: '800',
                                    color: isSelected
                                      ? primitives.neutral950
                                      : isPastDate
                                      ? primitives.neutral600
                                      : colors.textMuted,
                                    lineHeight: 9,
                                  }}
                                >
                                  +{dayItems.length - 3}
                                </Text>
                              ) : null}
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                    {renderWeekSpanBars(row, `m-${rowIndex}`)}
                  </View>
                ))}
              </View>

              {/* Band legend inside expanded month card (Figma 03.2) */}
              <View style={styles.legendRow}>
                {bands.slice(0, 2).map((b) => (
                  <View key={b.band_id} style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: b.band.color_hex }]} />
                    <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '600' }}>
                      {b.band.name.split(' ')[0]}
                    </Text>
                  </View>
                ))}
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: primitives.coral500 }]} />
                  <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '600' }}>
                    {tr('Conflict', 'Konflikt')}
                  </Text>
                </View>
              </View>
            </>
          ) : (
            /* 03.1 COMPACT WEEK STRIP WITH YELLOW VERTICAL PILL */
            <View style={styles.weekRowGroup}>
              <View style={styles.weekRow}>
                {(cellRows[0] ?? []).map((cell, idx) => {
                  const dayItems = (itemsByDay[cell.dateKey] ?? []).filter(
                    (item) => !isMultiDayCalendarItem(item)
                  );
                  const isSelected = cell.dateKey === selectedDateKey;
                  const isPastDate = cell.dateKey < todayDateKey;
                  const hasConflictDay = !isPastDate && conflictDateKeySet.has(cell.dateKey);
                  return (
                    <Pressable
                      key={cell.dateKey}
                      onPress={() => {
                        setSelectedDateKey(cell.dateKey);
                        setAnchorDate(cell.date);
                      }}
                      style={[
                        styles.weekPillCell,
                        isSelected
                          ? {
                              backgroundColor: isPastDate
                                ? colors.bgInteractive
                                : primitives.yellow500,
                            }
                          : cell.isToday
                          ? {
                              backgroundColor: colors.bgElevated,
                              borderColor: colors.brandSecondary,
                              borderWidth: 1,
                            }
                          : null,
                        hasConflictDay
                          ? {
                              borderColor: primitives.coral500,
                              borderWidth: 1.5,
                            }
                          : null,
                      ]}
                    >
                      <Text
                        style={{
                          color: isSelected
                            ? isPastDate
                              ? colors.textSecondary
                              : primitives.neutral950
                            : isPastDate
                            ? primitives.neutral600
                            : colors.textMuted,
                          fontSize: 11,
                          fontWeight: '600',
                        }}
                      >
                        {shortWeekdays[idx]}
                      </Text>
                      <Text
                        style={{
                          color: isSelected
                            ? isPastDate
                              ? colors.textSecondary
                              : primitives.neutral950
                            : isPastDate
                            ? primitives.neutral600
                            : colors.textPrimary,
                          fontSize: 15,
                          fontWeight: '800',
                        }}
                      >
                        {cell.dayOfMonth}
                      </Text>
                      <View style={styles.dotRow}>
                        {dayItems.slice(0, 3).map((item, dotIdx) => (
                          <View
                            key={`${cell.dateKey}-wdot-${dotIdx}`}
                            style={[
                              styles.dot,
                              {
                                backgroundColor: isPastDate
                                  ? primitives.neutral600
                                  : isSelected
                                  ? primitives.neutral950
                                  : getItemColor(item),
                              },
                            ]}
                          />
                        ))}
                        {dayItems.length > 3 ? (
                          <Text
                            style={{
                              fontSize: 8,
                              fontWeight: '800',
                              color: isSelected
                                ? primitives.neutral950
                                : isPastDate
                                ? primitives.neutral600
                                : colors.textMuted,
                              lineHeight: 9,
                            }}
                          >
                            +{dayItems.length - 3}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
              {renderWeekSpanBars(cellRows[0] ?? [], 'w-0')}
            </View>
          )}

          {/* Expand month / Collapse to week handle (Figma 03.1 & 03.2) */}
          <Pressable
            onPress={toggleExpandMonth}
            accessibilityRole="button"
            style={styles.expandHandle}
          >
            <View style={styles.expandLabelRow}>
              <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
                {expandedMonth ? tr('Collapse to week', 'Skupi na nedelju') : tr('Expand month', 'Proširi mesec')}
              </Text>
              {expandedMonth ? (
                <ChevronUp size={14} color={colors.brandSecondary} />
              ) : (
                <ChevronDown size={14} color={colors.brandSecondary} />
              )}
            </View>
            <View style={[styles.expandUnderline, { backgroundColor: colors.brandSecondary }]} />
          </Pressable>
          </View>
        </GestureDetector>

        {/* Primary "+ New event" / "+ Propose date" button below Calendar (Yellow; red reserved for conflicts) */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() =>
              router.push(isAdmin ? '/event/new?mode=event' : '/event/new?mode=proposal')
            }
            style={[
              styles.actionBtn,
              {
                backgroundColor: primitives.yellow500,
                borderColor: primitives.yellow500,
              },
            ]}
          >
            <Text style={{ color: primitives.neutral950, fontSize: 13.5, fontWeight: '800' }}>
              + {isAdmin ? tr('New event', 'Novi događaj') : tr('Propose date', 'Predloži termin')}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Filter Chips Row: All / Going / Maybe / Not going / Proposals */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {statusFilterOptions.map((opt) => {
            const active = statusFilter === opt.key;
            return (
              <Pressable
                key={opt.key}
                onPress={() => setStatusFilter(opt.key)}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: active ? opt.activeBg : colors.bgSurface,
                    borderColor: active ? opt.activeBorder : colors.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? opt.activeText : colors.textSecondary,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Conflict Warning Banner (Figma 03.1 red bar) */}
        {conflicts.length > 0 ? (
          <View
            style={[
              styles.conflictBanner,
              {
                backgroundColor: 'rgba(69, 26, 40, 0.72)',
                borderColor: primitives.coral500,
              },
            ]}
          >
            <Text style={{ color: primitives.coral400, fontSize: 12, fontWeight: '700' }}>
              {tr('High conflict:', 'Visok konflikt:')} {conflicts.length}{' '}
              {tr(`overlapping event${conflicts.length === 1 ? '' : 's'} (private to you)`, 'događaja u preklapanju (samo za tebe)')}
            </Text>
            {conflictDateKeys.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                {conflictDateKeys.map((dk) => (
                  <Pressable
                    key={`conflict-date-${dk}`}
                    onPress={() => jumpToDateKey(dk)}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: radii.full,
                      backgroundColor: 'rgba(255, 77, 109, 0.18)',
                      borderWidth: 1,
                      borderColor: primitives.coral500,
                    }}
                  >
                    <Text style={{ color: primitives.coral400, fontSize: 11, fontWeight: '700' }}>
                      {formatDateKeyShort(dk)} →
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <Text style={{ color: colors.textSecondary, fontSize: 11, marginTop: 4 }}>
              {tr(
                'Tap a date above to jump to it. Swipe right to accept one event (auto-rejects overlaps), or swipe left to reject individually.',
                'Dodirni datum iznad za prelazak. Prevuci udesno da prihvatiš događaj (automatski odbija preklapanja), ili ulevo da odbiješ pojedinačno.'
              )}
            </Text>
          </View>
        ) : null}

        {/* Selected Day Header */}
        <View style={styles.sectionHeaderRow}>
          <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
            {selectedDateDisplay} • {selectedDayItems.length}{' '}
            {tr(`event${selectedDayItems.length === 1 ? '' : 's'}`, selectedDayItems.length === 1 ? 'događaj' : 'događaja')}
          </Text>
        </View>

        {isLoading ? (
          <ActivityIndicator color={colors.brandSecondary} />
        ) : error ? (
          <View
            style={[
              styles.emptyDayCard,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.statusDanger, fontSize: 13 }}>
              {tr('Could not load your schedule.', 'Nije moguće učitati tvoj raspored.')}
            </Text>
            <Button label={t.states.retry} variant="secondary" onPress={() => refetch()} />
          </View>
        ) : selectedDayItems.length === 0 ? (
          <View
            style={[
              styles.emptyDayCard,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              {statusFilter === 'all'
                ? tr(
                    `No rehearsals, gigs, or busy blocks on ${selectedDateDisplay}.`,
                    `Nema proba, svirki ni zauzeća za ${selectedDateDisplay}.`
                  )
                : tr(
                    `No ${
                      statusFilterOptions.find((o) => o.key === statusFilter)?.label.toLowerCase() ??
                      statusFilter
                    } items on ${selectedDateDisplay}.`,
                    `Nema stavki (${
                      statusFilterOptions.find((o) => o.key === statusFilter)?.label.toLowerCase() ??
                      statusFilter
                    }) za ${selectedDateDisplay}.`
                  )}
            </Text>
            {statusFilter !== 'all' ? (
              <Pressable
                onPress={() => setStatusFilter('all')}
                style={[
                  styles.filterPill,
                  {
                    alignSelf: 'flex-start',
                    backgroundColor: primitives.cyan900,
                    borderColor: primitives.cyan500,
                  },
                ]}
              >
                <Text style={{ color: primitives.cyan300, fontSize: 12, fontWeight: '700' }}>
                  {tr('Show all events', 'Prikaži sve događaje')}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          selectedDayItems.map((item) => renderItemCard(item, false, 'day'))
        )}

        {/* Upcoming events if selected day is empty */}
        {selectedDayItems.length === 0 && upcomingItems.length > 0 ? (
          <View style={{ gap: 8, marginTop: 4 }}>
            <Text style={{ color: colors.brandSecondary, fontSize: 13, fontWeight: '700' }}>
              {tr('Upcoming in', 'Predstojeće u')} {monthYearLabel}
            </Text>
            {upcomingItems.map((item) => renderItemCard(item, true, 'up'))}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  fixedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: 48,
    paddingBottom: 10,
    zIndex: 20,
  },
  busyHeaderPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  content: { paddingHorizontal: spacing.lg, paddingTop: 4, paddingBottom: 112, gap: 12 },

  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthNavGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  navIconBtn: { padding: 4 },
  monthTitle: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  busyTimePill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.full,
    borderWidth: 1,
  },

  segmentBar: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radii.full,
    alignItems: 'center',
  },

  calendarCard: {
    borderRadius: 22,
    padding: 14,
    paddingBottom: 10,
    gap: 8,
  },
  weekRowGroup: { width: '100%', gap: 2 },
  weekRow: { flexDirection: 'row', width: '100%' },
  spanTrack: {
    position: 'relative',
    width: '100%',
    marginTop: 1,
    marginBottom: 2,
  },
  weekdayHeaderCell: { flex: 1, alignItems: 'center', paddingVertical: 4 },
  gridRows: { gap: 4 },
  monthDayCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    minHeight: 42,
    borderRadius: 12,
    gap: 3,
  },
  weekPillCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 16,
    gap: 4,
  },
  dotRow: {
    flexDirection: 'row',
    gap: 3,
    minHeight: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 4.5, height: 4.5, borderRadius: 999 },

  legendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 14,
    paddingTop: 4,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 6, height: 6, borderRadius: 999 },

  expandHandle: {
    alignItems: 'center',
    paddingTop: 4,
    gap: 5,
  },
  expandLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  expandUnderline: { width: 32, height: 2.5, borderRadius: 999, opacity: 0.7 },

  actionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  actionBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
  },

  conflictBanner: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },

  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  eventCard: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 12,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  eventCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  conflictPill: {
    backgroundColor: primitives.coral900,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  conflictPillText: {
    color: primitives.coral400,
    fontSize: 10,
    fontWeight: '700',
  },
  acceptedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: primitives.emerald900,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  acceptedPillText: {
    color: primitives.emerald400,
    fontSize: 10,
    fontWeight: '700',
  },
  maybePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: primitives.amber900,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  maybePillText: {
    color: primitives.amber400,
    fontSize: 10,
    fontWeight: '700',
  },
  rejectedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: primitives.coral900,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  rejectedPillText: {
    color: primitives.coral400,
    fontSize: 10,
    fontWeight: '700',
  },
  eventAccentBar: { width: 4, borderRadius: 999 },
  emptyDayCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
});
