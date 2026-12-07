import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { buildMonthGrid, toDateKey, type CalendarDayCell } from '@/lib/scheduling';
import { ModalBackdrop, modalSurfaceColors } from '@/components/ModalBackdrop';
import { useTheme } from '@/providers/AppProviders';
import { primitives, radii, spacing } from '@/theme/tokens';

const SHORT_WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

function parseDateKey(dateKey: string): Date {
  const parts = dateKey.split('-').map(Number);
  const [y, m, d] = parts;
  if (y && m && d) {
    return new Date(y, m - 1, d);
  }
  return new Date();
}

export interface OccupiedDateEntry {
  title: string;
  timeLabel?: string;
  kind: 'confirmed' | 'busy' | 'proposed';
}

export interface DatePickerModalProps {
  visible: boolean;
  title?: string;
  /** 'single' picks one date; 'range' picks startDate + endDate in one modal */
  mode?: 'single' | 'range';
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD (used when mode === 'range')
  /** Map of YYYY-MM-DD -> existing events / busy blocks so occupied days are visibly marked */
  occupiedDates?: Record<string, OccupiedDateEntry[]>;
  onClose: () => void;
  onConfirm: (result: { startDate: string; endDate: string }) => void;
}

/**
 * BandTime Calendar Dialog Modal — Figma 03.2 dark violet + cyan + yellow aesthetic.
 * Supports picking either a single date or a multi-day start -> end range.
 */
export function DatePickerModal({
  visible,
  title = 'Select date',
  mode = 'single',
  startDate,
  endDate,
  occupiedDates,
  onClose,
  onConfirm,
}: DatePickerModalProps) {
  const { colors } = useTheme();

  const [viewMonth, setViewMonth] = useState<Date>(() => parseDateKey(startDate));
  const [draftStart, setDraftStart] = useState<string>(startDate);
  const [draftEnd, setDraftEnd] = useState<string>(endDate ?? startDate);
  const [pickingEnd, setPickingEnd] = useState(false);

  useEffect(() => {
    if (visible) {
      setDraftStart(startDate);
      setDraftEnd(endDate ?? startDate);
      setViewMonth(parseDateKey(startDate));
      setPickingEnd(false);
    }
  }, [visible, startDate, endDate]);

  const monthLabel = useMemo(
    () => viewMonth.toLocaleDateString([], { month: 'long', year: 'numeric' }),
    [viewMonth]
  );

  const cellRows = useMemo(() => {
    const flat = buildMonthGrid(viewMonth.getFullYear(), viewMonth.getMonth());
    const rows: CalendarDayCell[][] = [];
    for (let i = 0; i < flat.length; i += 7) {
      rows.push(flat.slice(i, i + 7));
    }
    return rows;
  }, [viewMonth]);

  const shiftMonth = (delta: number) => {
    setViewMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  const handleDayPress = (cell: CalendarDayCell) => {
    if (mode === 'single') {
      setDraftStart(cell.dateKey);
      setDraftEnd(cell.dateKey);
      return;
    }

    // Range mode: first tap sets start, second tap sets end (swapping if earlier)
    if (!pickingEnd) {
      setDraftStart(cell.dateKey);
      setDraftEnd(cell.dateKey);
      setPickingEnd(true);
    } else {
      if (cell.dateKey < draftStart) {
        setDraftEnd(draftStart);
        setDraftStart(cell.dateKey);
      } else {
        setDraftEnd(cell.dateKey);
      }
      setPickingEnd(false);
    }
  };

  const hasAnyOccupied = useMemo(
    () => Boolean(occupiedDates && Object.keys(occupiedDates).length > 0),
    [occupiedDates]
  );

  const selectedOccupiedEntries = useMemo(() => {
    if (!occupiedDates) return [];
    const results: Array<OccupiedDateEntry & { dateKey: string }> = [];
    const rangeEnd = mode === 'range' ? draftEnd : draftStart;
    for (const [k, list] of Object.entries(occupiedDates)) {
      if (k >= draftStart && k <= rangeEnd) {
        for (const item of list) {
          results.push({ ...item, dateKey: k });
        }
      }
    }
    return results.slice(0, 4);
  }, [occupiedDates, draftStart, draftEnd, mode]);

  const handleToday = () => {
    const now = new Date();
    const key = toDateKey(now);
    setViewMonth(now);
    setDraftStart(key);
    setDraftEnd(key);
    setPickingEnd(false);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <ModalBackdrop align="center" onPress={onClose}>
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={[
            styles.dialog,
            {
              backgroundColor: modalSurfaceColors.background,
              borderColor: modalSurfaceColors.border,
            },
          ]}
        >
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={{ gap: 2 }}>
              <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
                {title}
              </Text>
              <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '600' }}>
                {mode === 'range'
                  ? draftStart === draftEnd
                    ? `${draftStart} (tap end date for multi-day)`
                    : `${draftStart}  →  ${draftEnd}`
                  : draftStart}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn}>
              <X size={18} color={colors.textMuted} />
            </Pressable>
          </View>

          {/* Month Navigation */}
          <View style={styles.monthBar}>
            <Pressable
              onPress={() => shiftMonth(-1)}
              hitSlop={10}
              style={[styles.navBtn, { backgroundColor: colors.bgElevated }]}
            >
              <ChevronLeft size={18} color={colors.textPrimary} />
            </Pressable>
            <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
              {monthLabel}
            </Text>
            <Pressable
              onPress={() => shiftMonth(1)}
              hitSlop={10}
              style={[styles.navBtn, { backgroundColor: colors.bgElevated }]}
            >
              <ChevronRight size={18} color={colors.textPrimary} />
            </Pressable>
          </View>

          {/* Weekday Labels */}
          <View style={styles.weekRow}>
            {SHORT_WEEKDAYS.map((d, idx) => (
              <View key={`${d}-${idx}`} style={styles.weekdayCell}>
                <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '700' }}>
                  {d}
                </Text>
              </View>
            ))}
          </View>

          {/* Calendar Grid */}
          <View style={styles.grid}>
            {cellRows.map((row, rIdx) => (
              <View key={`r-${rIdx}`} style={styles.weekRow}>
                {row.map((cell) => {
                  const isStart = cell.dateKey === draftStart;
                  const isEnd = mode === 'range' && cell.dateKey === draftEnd;
                  const isEndpoint = isStart || isEnd;
                  const isInRange =
                    mode === 'range' && cell.dateKey > draftStart && cell.dateKey < draftEnd;
                  const dayOccupied = occupiedDates?.[cell.dateKey] ?? [];
                  const hasConfirmedOrBusy = dayOccupied.some(
                    (o) => o.kind === 'confirmed' || o.kind === 'busy'
                  );
                  const hasProposedOnly = dayOccupied.length > 0 && !hasConfirmedOrBusy;

                  return (
                    <Pressable
                      key={cell.dateKey}
                      onPress={() => handleDayPress(cell)}
                      style={[
                        styles.dayCell,
                        isEndpoint
                          ? { backgroundColor: primitives.yellow500 }
                          : isInRange
                          ? { backgroundColor: 'rgba(138, 56, 245, 0.34)' }
                          : hasConfirmedOrBusy
                          ? {
                              backgroundColor: 'rgba(244, 63, 94, 0.16)',
                              borderColor: 'rgba(244, 63, 94, 0.45)',
                              borderWidth: 1,
                            }
                          : hasProposedOnly
                          ? {
                              backgroundColor: 'rgba(245, 158, 11, 0.14)',
                              borderColor: 'rgba(245, 158, 11, 0.4)',
                              borderWidth: 1,
                            }
                          : cell.isToday
                          ? {
                              backgroundColor: colors.bgElevated,
                              borderColor: colors.brandSecondary,
                              borderWidth: 1.25,
                            }
                          : null,
                      ]}
                    >
                      <Text
                        style={{
                          color: isEndpoint
                            ? primitives.neutral950
                            : isInRange
                            ? primitives.white
                            : cell.inCurrentMonth
                            ? colors.textPrimary
                            : colors.borderStrong,
                          fontSize: 13,
                          fontWeight: isEndpoint || cell.isToday || dayOccupied.length > 0 ? '800' : '500',
                        }}
                      >
                        {cell.dayOfMonth}
                      </Text>
                      {dayOccupied.length > 0 ? (
                        <View
                          style={{
                            width: 5,
                            height: 5,
                            borderRadius: 3,
                            marginTop: 1,
                            backgroundColor: isEndpoint
                              ? primitives.neutral950
                              : hasConfirmedOrBusy
                              ? primitives.coral400
                              : primitives.amber400,
                          }}
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          {/* Occupied Legend & Selected Day Conflict Preview */}
          {hasAnyOccupied ? (
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', gap: 14, justifyContent: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: primitives.coral400 }} />
                  <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '600' }}>
                    Occupied / Busy
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: primitives.amber400 }} />
                  <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '600' }}>
                    Proposed
                  </Text>
                </View>
              </View>

              {selectedOccupiedEntries.length > 0 ? (
                <View
                  style={{
                    backgroundColor: 'rgba(244, 63, 94, 0.14)',
                    borderWidth: 1,
                    borderColor: 'rgba(244, 63, 94, 0.45)',
                    borderRadius: radii.md,
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    gap: 2,
                  }}
                >
                  <Text style={{ color: primitives.coral400, fontSize: 11, fontWeight: '800' }}>
                    Already scheduled on selected date:
                  </Text>
                  {selectedOccupiedEntries.map((item, idx) => (
                    <Text
                      key={`${item.dateKey}-${idx}`}
                      numberOfLines={1}
                      style={{ color: primitives.neutral100, fontSize: 11, fontWeight: '600' }}
                    >
                      • {item.dateKey}: {item.title}
                      {item.timeLabel ? ` (${item.timeLabel})` : ''}
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Footer Buttons */}
          <View style={styles.footerRow}>
            <Pressable
              onPress={handleToday}
              style={[
                styles.todayBtn,
                { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault },
              ]}
            >
              <Text style={{ color: colors.brandSecondary, fontSize: 13, fontWeight: '700' }}>
                Today
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                onConfirm({ startDate: draftStart, endDate: draftEnd });
                onClose();
              }}
              style={styles.confirmBtn}
            >
              <Text style={styles.confirmBtnText}>
                {mode === 'range' && draftStart !== draftEnd ? 'Apply date range' : 'Confirm date'}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </ModalBackdrop>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 8, 23, 0.76)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  dialog: {
    borderRadius: 24,
    borderWidth: 1.25,
    padding: 18,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  closeBtn: { padding: 4 },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekRow: { flexDirection: 'row', width: '100%' },
  weekdayCell: { flex: 1, alignItems: 'center', paddingVertical: 4 },
  grid: { gap: 4 },
  dayCell: {
    flex: 1,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  todayBtn: {
    paddingHorizontal: 16,
    minHeight: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtn: {
    flex: 1,
    backgroundColor: primitives.emerald500,
    minHeight: 44,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: {
    color: primitives.neutral950,
    fontSize: 14,
    fontWeight: '800',
  },
});
