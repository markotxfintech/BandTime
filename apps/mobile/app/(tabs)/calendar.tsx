import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BandSwitcherBar } from '@/components/BandSwitcherBar';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import { fetchUnifiedCalendar } from '@/api/phase2';
import { queryKeys } from '@/lib/queryKeys';
import {
  WEEKDAY_LABELS,
  buildMonthGrid,
  buildWeekStrip,
  formatEventTypeLabel,
  formatTimeRange,
  groupCalendarItemsByDay,
  toDateKey,
} from '@/lib/scheduling';
import { en } from '@/i18n/en';
import { radii, spacing } from '@/theme/tokens';
import type { UnifiedCalendarItem } from '@/types/database';

type ScopeFilter = 'all' | 'selected_band' | 'personal';

export default function CalendarScreen() {
  const { colors } = useTheme();
  const { user, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const userId = user?.id ?? null;

  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => toDateKey(new Date()));
  const [expandedMonth, setExpandedMonth] = useState(false);
  const [scope, setScope] = useState<ScopeFilter>('all');
  const [includeProposed, setIncludeProposed] = useState(true);

  const monthYearLabel = useMemo(
    () =>
      anchorDate.toLocaleDateString([], {
        month: 'long',
        year: 'numeric',
      }),
    [anchorDate]
  );

  const cells = useMemo(
    () =>
      expandedMonth
        ? buildMonthGrid(anchorDate.getFullYear(), anchorDate.getMonth())
        : buildWeekStrip(anchorDate),
    [anchorDate, expandedMonth]
  );

  // Fetch generous 6-week range covering the entire visible grid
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
      ? queryKeys.unifiedCalendarRange(userId, rangeStartIso, rangeEndIso, filterBandId, includeProposed)
      : ['anon', 'calendar'],
    queryFn: () =>
      fetchUnifiedCalendar({
        startAt: rangeStartIso,
        endAt: rangeEndIso,
        bandId: filterBandId,
        includeProposed,
      }),
    enabled: Boolean(userId),
  });

  const visibleItems = useMemo(() => {
    if (scope === 'personal') {
      return rawItems.filter((item) => item.item_type === 'personal_event');
    }
    return rawItems;
  }, [rawItems, scope]);

  const itemsByDay = useMemo(() => groupCalendarItemsByDay(visibleItems), [visibleItems]);
  const selectedDayItems = itemsByDay[selectedDateKey] ?? [];
  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';

  const shiftRange = (delta: number) => {
    setAnchorDate((prev) => {
      if (expandedMonth) {
        return new Date(prev.getFullYear(), prev.getMonth() + delta, 1);
      }
      return new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + delta * 7);
    });
  };

  const openItem = (item: UnifiedCalendarItem) => {
    if (item.item_type === 'event') {
      router.push(`/event/${item.item_id}`);
    } else if (item.item_type === 'poll_option' && item.poll_id) {
      router.push(`/poll/${item.poll_id}`);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BandSwitcherBar />

        {/* Scope & proposed filter bar */}
        <View style={styles.filterRow}>
          {(
            [
              { id: 'all', label: en.calendar.allBands },
              { id: 'selected_band', label: activeBand?.band.name ?? en.calendar.selectedBand },
              { id: 'personal', label: en.calendar.personalOnly },
            ] as const
          ).map((tab) => {
            const active = scope === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setScope(tab.id)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.brandSecondarySubtle : colors.bgSurface,
                    borderColor: active ? colors.brandSecondary : colors.borderSubtle,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    color: active ? colors.brandSecondary : colors.textSecondary,
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}

          <Pressable
            onPress={() => setIncludeProposed((v) => !v)}
            style={[
              styles.filterChip,
              {
                backgroundColor: includeProposed ? colors.brandVioletSubtle : colors.bgSurface,
                borderColor: includeProposed ? colors.brandViolet : colors.borderSubtle,
              },
            ]}
          >
            <Text
              style={{
                color: includeProposed ? colors.brandViolet : colors.textMuted,
                fontSize: 12,
                fontWeight: '600',
              }}
            >
              {en.calendar.includeProposed}
            </Text>
          </Pressable>
        </View>

        {/* Expandable Week Strip <-> Full Month Bento Card */}
        <BentoCard>
          <View style={styles.calHeader}>
            <View style={styles.navRow}>
              <Pressable onPress={() => shiftRange(-1)} style={styles.navBtn}>
                <Text style={{ color: colors.textSecondary, fontSize: 16, fontWeight: '700' }}>‹</Text>
              </Pressable>
              <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '700' }}>
                {monthYearLabel}
              </Text>
              <Pressable onPress={() => shiftRange(1)} style={styles.navBtn}>
                <Text style={{ color: colors.textSecondary, fontSize: 16, fontWeight: '700' }}>›</Text>
              </Pressable>
            </View>
            <Pressable
              onPress={() => setExpandedMonth((e) => !e)}
              style={[
                styles.expandBtn,
                { backgroundColor: colors.bgInteractive, borderColor: colors.borderDefault },
              ]}
            >
              <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '600' }}>
                {expandedMonth ? en.calendar.collapseWeek : en.calendar.expandMonth}
              </Text>
            </Pressable>
          </View>

          {/* Weekday labels */}
          <View style={styles.weekRow}>
            {WEEKDAY_LABELS.map((day) => (
              <Text key={day} style={[styles.weekdayText, { color: colors.textMuted }]}>
                {day}
              </Text>
            ))}
          </View>

          {/* Day cells (7 in week mode, 42 in month mode) */}
          <View style={styles.gridWrap}>
            {cells.map((cell) => {
              const dayItems = itemsByDay[cell.dateKey] ?? [];
              const isSelected = cell.dateKey === selectedDateKey;
              const hasConflict = dayItems.some((i) => i.has_conflict);
              return (
                <Pressable
                  key={cell.dateKey}
                  onPress={() => setSelectedDateKey(cell.dateKey)}
                  style={[
                    styles.dayCell,
                    {
                      backgroundColor: isSelected
                        ? colors.brandPrimarySubtle
                        : cell.isToday
                        ? colors.bgInteractive
                        : 'transparent',
                      borderColor: isSelected
                        ? colors.brandPrimary
                        : hasConflict
                        ? colors.statusDanger
                        : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: isSelected
                        ? colors.textPrimary
                        : cell.inCurrentMonth
                        ? colors.textPrimary
                        : colors.textMuted,
                      fontSize: 13,
                      fontWeight: isSelected || cell.isToday ? '700' : '500',
                    }}
                  >
                    {cell.dayOfMonth}
                  </Text>
                  <View style={styles.dotRow}>
                    {dayItems.slice(0, 3).map((item) => (
                      <View
                        key={`${item.item_type}-${item.item_id}`}
                        style={[styles.dot, { backgroundColor: item.band_color_hex }]}
                      />
                    ))}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </BentoCard>

        {/* Action bar */}
        <View style={styles.actionRow}>
          {activeBand ? (
            <Button
              label={isAdmin ? en.calendar.addEvent : en.calendar.proposeDate}
              variant="gradient"
              onPress={() =>
                router.push(isAdmin ? '/event/new?mode=event' : '/event/new?mode=proposal')
              }
              style={{ flex: 1 }}
            />
          ) : null}
          <Button
            label={en.calendar.addPersonalBlock}
            variant="secondary"
            onPress={() => router.push('/event/new?mode=personal')}
            style={{ flex: 1 }}
          />
        </View>

        {/* Selected day agenda */}
        <BentoCard>
          <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
            Schedule for {selectedDateKey}
          </Text>

          {isLoading ? (
            <ActivityIndicator color={colors.brandSecondary} />
          ) : error ? (
            <View style={{ gap: spacing.sm }}>
              <Text style={{ color: colors.statusDanger, fontSize: 13 }}>
                Could not load calendar items.
              </Text>
              <Button label={en.states.retry} variant="ghost" onPress={() => refetch()} />
            </View>
          ) : selectedDayItems.length === 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>{en.calendar.noItemsDay}</Text>
          ) : (
            selectedDayItems.map((item) => (
              <Pressable
                key={`${item.item_type}-${item.item_id}`}
                onPress={() => openItem(item)}
                style={[
                  styles.agendaCard,
                  {
                    backgroundColor: colors.bgElevated,
                    borderLeftColor: item.band_color_hex,
                    borderColor: item.has_conflict ? colors.statusDanger : colors.borderSubtle,
                  },
                ]}
              >
                <View style={styles.agendaTop}>
                  <Text style={{ color: item.band_color_hex, fontSize: 11, fontWeight: '700' }}>
                    {item.band_name} • {formatEventTypeLabel(item.event_type)}
                  </Text>
                  {item.has_conflict ? (
                    <View
                      style={[
                        styles.conflictPill,
                        {
                          backgroundColor:
                            item.highest_conflict_severity === 'high'
                              ? colors.statusDangerBg
                              : colors.statusWarningBg,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color:
                            item.highest_conflict_severity === 'high'
                              ? colors.statusDanger
                              : colors.statusWarning,
                          fontSize: 10,
                          fontWeight: '700',
                        }}
                      >
                        {item.highest_conflict_severity === 'high'
                          ? en.calendar.conflictHigh
                          : en.calendar.conflictMedium}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                  {item.title}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {formatTimeRange(item.start_at, item.end_at)}
                  {item.location_name ? ` • ${item.location_name}` : ''}
                </Text>
                {item.rsvp_status ? (
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    Your response: {item.rsvp_status.replace('_', ' ')}
                    {item.rsvp_note ? ` — "${item.rsvp_note}"` : ''}
                  </Text>
                ) : null}
              </Pressable>
            ))
          )}
        </BentoCard>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 110, gap: spacing.lg },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
    maxWidth: 150,
  },
  calHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  navBtn: { paddingHorizontal: 8, paddingVertical: 4 },
  expandBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  weekRow: { flexDirection: 'row', justifyContent: 'space-between' },
  weekdayText: { width: '14.28%', textAlign: 'center', fontSize: 11, fontWeight: '600' },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: {
    width: '14.28%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    gap: 3,
  },
  dotRow: { flexDirection: 'row', gap: 3, height: 6 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  actionRow: { flexDirection: 'row', gap: spacing.sm },
  agendaCard: {
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderLeftWidth: 4,
    gap: 4,
  },
  agendaTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  conflictPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radii.full },
});
