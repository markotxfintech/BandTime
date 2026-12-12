import React, { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, X } from 'lucide-react-native';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { ModalBackdrop, modalSurfaceColors } from '@/components/ModalBackdrop';
import {
  ACTIVITY_TYPE_META,
  getParticipantDisplayName,
  validateActivityInput,
} from '@/lib/itinerary';
import { useTheme } from '@/providers/AppProviders';
import { formatTimeInput } from '@/lib/inputMasks';
import { primitives, radii } from '@/theme/tokens';
import type {
  EventItineraryActivity,
  EventParticipant,
  ItineraryActivityType,
  ItineraryTimeType,
} from '@/types/database';

interface ActivityModalProps {
  visible: boolean;
  defaultDate: string;
  initialActivityType?: ItineraryActivityType;
  editingActivity: EventItineraryActivity | null;
  participants: EventParticipant[];
  saving: boolean;
  onClose: () => void;
  onSave: (
    payload: {
      activityType: ItineraryActivityType;
      name: string;
      locationName: string;
      address: string;
      googleMapsUrl: string;
      activityDate: string;
      timeType: ItineraryTimeType;
      fixedTime: string;
      windowFrom: string;
      windowTo: string;
      endDate: string;
      notes: string;
      participationScope: 'all' | 'selected';
      participantIds: string[];
    },
    opts?: { addAnother?: boolean }
  ) => void;
  onDelete?: (activityId: string) => void;
}

export function ActivityModal({
  visible,
  defaultDate,
  initialActivityType = 'departure',
  editingActivity,
  participants,
  saving,
  onClose,
  onSave,
  onDelete,
}: ActivityModalProps) {
  const { colors } = useTheme();
  const [activityType, setActivityType] = useState<ItineraryActivityType>('soundcheck');
  const [name, setName] = useState('Soundcheck');
  const [locationName, setLocationName] = useState('');
  const [address, setAddress] = useState('');
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [activityDate, setActivityDate] = useState(defaultDate);
  const [timeType, setTimeType] = useState<ItineraryTimeType>('fixed');
  const [fixedTime, setFixedTime] = useState('18:00');
  const [windowFrom, setWindowFrom] = useState('19:00');
  const [windowTo, setWindowTo] = useState('20:00');
  const [endDate, setEndDate] = useState(defaultDate);
  const [notes, setNotes] = useState('');
  const [participationScope, setParticipationScope] = useState<'all' | 'selected'>('all');
  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmDialog, setConfirmDialog] = useState<'blank' | 'delete' | null>(null);
  const wasVisibleRef = useRef(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    const justOpened = visible && !wasVisibleRef.current;
    wasVisibleRef.current = visible;
    if (!visible) {
      setConfirmDialog(null);
      return;
    }
    if (!justOpened) return;
    setErrors({});
    setConfirmDialog(null);
    if (editingActivity) {
      setActivityType(editingActivity.activity_type);
      setName(editingActivity.name);
      setLocationName(editingActivity.location_name ?? '');
      setAddress(editingActivity.address ?? '');
      setGoogleMapsUrl(editingActivity.google_maps_url ?? '');
      setActivityDate(editingActivity.activity_date);
      setTimeType(editingActivity.time_type);
      setFixedTime(editingActivity.fixed_time ?? '18:00');
      setWindowFrom(editingActivity.window_from ?? '19:00');
      setWindowTo(editingActivity.window_to ?? '20:00');
      setEndDate(editingActivity.end_date ?? editingActivity.activity_date);
      setNotes(editingActivity.notes ?? '');
      setParticipationScope(editingActivity.participation_scope);
      setParticipantIds(editingActivity.participant_ids ?? []);
    } else {
      const initMeta = ACTIVITY_TYPE_META.find((m) => m.id === initialActivityType);
      setActivityType(initialActivityType);
      setName(initMeta?.suggestedTitle ?? 'Departure');
      setLocationName('');
      setAddress('');
      setGoogleMapsUrl('');
      setActivityDate(defaultDate);
      setTimeType('fixed');
      setFixedTime(initialActivityType === 'departure' ? '09:00' : '18:00');
      setWindowFrom('19:00');
      setWindowTo('20:00');
      setEndDate(defaultDate);
      setNotes('');
      setParticipationScope('all');
      setParticipantIds([]);
    }
  }, [visible, editingActivity, defaultDate, initialActivityType]);

  const handleSelectType = (nextType: ItineraryActivityType) => {
    const prevMeta = ACTIVITY_TYPE_META.find((m) => m.id === activityType);
    const nextMeta = ACTIVITY_TYPE_META.find((m) => m.id === nextType);
    setActivityType(nextType);
    if (!editingActivity && nextMeta && (!name.trim() || name === prevMeta?.suggestedTitle)) {
      setName(nextMeta.suggestedTitle);
    }
  };

  const toggleParticipant = (pid: string) => {
    setParticipantIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const handleSubmit = (addAnother = false) => {
    // If user taps Save on a fresh empty screen with no details entered, ask to confirm & finish
    const isBlankNewForm =
      !editingActivity &&
      !addAnother &&
      !locationName.trim() &&
      !address.trim() &&
      !googleMapsUrl.trim() &&
      !notes.trim() &&
      participationScope === 'all';

    if (isBlankNewForm) {
      Keyboard.dismiss();
      setConfirmDialog('blank');
      return;
    }

    const result = validateActivityInput({
      activityType,
      name,
      locationName,
      address,
      googleMapsUrl,
      date: activityDate,
      timeType,
      fixedTime,
      windowFrom,
      windowTo,
      endDate: endDate || activityDate,
      notes,
      participationScope,
      participantIds,
    });
    if (!result.valid) {
      setErrors(result.errors);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    setErrors({});
    onSave(
      {
        activityType,
        name,
        locationName,
        address,
        googleMapsUrl,
        activityDate,
        timeType,
        fixedTime,
        windowFrom,
        windowTo,
        endDate: endDate || activityDate,
        notes,
        participationScope,
        participantIds,
      },
      { addAnother }
    );
    if (addAnother && !editingActivity) {
      Keyboard.dismiss();
      // Advance cleanly for the next activity while keeping the same date
      const nextMeta = ACTIVITY_TYPE_META.find((m) => m.id === 'soundcheck');
      setActivityType('soundcheck');
      setName(nextMeta?.suggestedTitle ?? 'Soundcheck');
      setLocationName('');
      setAddress('');
      setGoogleMapsUrl('');
      setNotes('');
      setParticipationScope('all');
      setParticipantIds([]);
      setTimeout(() => {
        scrollRef.current?.scrollTo({ y: 0, animated: true });
      }, 60);
    }
  };

  const currentMeta = ACTIVITY_TYPE_META.find((m) => m.id === activityType);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={[styles.fullScreen, { backgroundColor: colors.bgCanvas }]}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1 }}
        >
          <View style={styles.header}>
            <Pressable onPress={onClose} hitSlop={10}>
              <Text style={styles.backText}>← Cancel</Text>
            </Pressable>
            <Text style={styles.title}>
              {editingActivity ? 'Edit Activity' : 'Add Activity'}
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <X size={20} color={primitives.neutral400} />
            </Pressable>
          </View>

          <KeyboardAwareScrollView
            ref={scrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={styles.scrollBody}
          >
            {/* Activity Type */}
            <View style={styles.field}>
              <Text style={styles.label}>Activity type *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {ACTIVITY_TYPE_META.map((t) => {
                  const active = t.id === activityType;
                  return (
                    <Pressable
                      key={t.id}
                      onPress={() => handleSelectType(t.id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? primitives.magenta900 : colors.bgElevated,
                          borderColor: active ? primitives.magenta500 : colors.borderDefault,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? primitives.magenta300 : primitives.neutral200,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {t.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* Activity Name */}
            <View style={styles.field}>
              <Text style={styles.label}>Activity name *</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="Add activity title"
                placeholderTextColor={primitives.neutral400}
                style={[styles.input, errors.name ? styles.inputError : null]}
              />
              {errors.name ? <Text style={styles.errText}>{errors.name}</Text> : null}
            </View>

            {/* Date & Time Type */}
            <View style={styles.row}>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>Date (YYYY-MM-DD) *</Text>
                <TextInput
                  value={activityDate}
                  onChangeText={(val) => {
                    setActivityDate(val);
                    if (!endDate || endDate < val) setEndDate(val);
                  }}
                  placeholder="2026-12-20"
                  placeholderTextColor={primitives.neutral400}
                  style={[styles.input, errors.date ? styles.inputError : null]}
                />
                {errors.date ? <Text style={styles.errText}>{errors.date}</Text> : null}
              </View>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Time type *</Text>
              <View style={styles.row}>
                {(['fixed', 'window'] as const).map((tt) => {
                  const active = timeType === tt;
                  return (
                    <Pressable
                      key={tt}
                      onPress={() => setTimeType(tt)}
                      style={[
                        styles.radioBtn,
                        {
                          backgroundColor: active ? primitives.cyan900 : colors.bgElevated,
                          borderColor: active ? primitives.cyan400 : colors.borderDefault,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? primitives.cyan300 : primitives.neutral200,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {tt === 'fixed' ? 'Fixed Time' : 'Time Window'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {timeType === 'fixed' ? (
              <View style={styles.field}>
                <Text style={styles.label}>Time (24h HH:mm) *</Text>
                <TextInput
                  value={fixedTime}
                  onChangeText={setFixedTime}
                  placeholder="18:00"
                  placeholderTextColor={primitives.neutral400}
                  style={[styles.input, errors.fixedTime ? styles.inputError : null]}
                />
                {errors.fixedTime ? <Text style={styles.errText}>{errors.fixedTime}</Text> : null}
              </View>
            ) : (
              <>
                <View style={styles.row}>
                  <View style={[styles.field, { flex: 1 }]}>
                    <Text style={styles.label}>From (HH:mm) *</Text>
                    <TextInput
                      value={windowFrom}
                      onChangeText={(val) => setWindowFrom(formatTimeInput(val))}
                      placeholder="HH:MM"
                      placeholderTextColor={primitives.neutral400}
                      keyboardType="number-pad"
                      maxLength={5}
                      style={[styles.input, errors.windowFrom ? styles.inputError : null]}
                    />
                    {errors.windowFrom ? <Text style={styles.errText}>{errors.windowFrom}</Text> : null}
                  </View>
                  <View style={[styles.field, { flex: 1 }]}>
                    <Text style={styles.label}>To (HH:mm) *</Text>
                    <TextInput
                      value={windowTo}
                      onChangeText={(val) => setWindowTo(formatTimeInput(val))}
                      placeholder="HH:MM"
                      placeholderTextColor={primitives.neutral400}
                      keyboardType="number-pad"
                      maxLength={5}
                      style={[styles.input, errors.windowTo ? styles.inputError : null]}
                    />
                    {errors.windowTo ? <Text style={styles.errText}>{errors.windowTo}</Text> : null}
                  </View>
                </View>
                <View style={styles.field}>
                  <Text style={styles.label}>End date (for overnight windows)</Text>
                  <TextInput
                    value={endDate}
                    onChangeText={setEndDate}
                    placeholder={activityDate}
                    placeholderTextColor={primitives.neutral400}
                    style={[styles.input, errors.endDate ? styles.inputError : null]}
                  />
                  {errors.endDate ? <Text style={styles.errText}>{errors.endDate}</Text> : null}
                </View>
              </>
            )}

            {/* Location & Address */}
            <View style={styles.field}>
              <Text style={styles.label}>Location name (optional)</Text>
              <TextInput
                value={locationName}
                onChangeText={setLocationName}
                placeholder="Venue, hotel or restaurant name"
                placeholderTextColor={primitives.neutral400}
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>
                Address {currentMeta?.addressOptional ? '(optional for Travel / Other)' : '*'}
              </Text>
              <TextInput
                value={address}
                onChangeText={setAddress}
                placeholder="Street address, city, country"
                placeholderTextColor={primitives.neutral400}
                style={[styles.input, errors.address ? styles.inputError : null]}
              />
              {errors.address ? <Text style={styles.errText}>{errors.address}</Text> : null}
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Google Maps pin URL (optional)</Text>
              <TextInput
                value={googleMapsUrl}
                onChangeText={setGoogleMapsUrl}
                autoCapitalize="none"
                placeholder="https://maps.app.goo.gl/..."
                placeholderTextColor={primitives.neutral400}
                style={[styles.input, errors.googleMapsUrl ? styles.inputError : null]}
              />
              {errors.googleMapsUrl ? <Text style={styles.errText}>{errors.googleMapsUrl}</Text> : null}
            </View>

            {/* Participation Scope */}
            <View style={styles.field}>
              <Text style={styles.label}>Participants</Text>
              <View style={styles.row}>
                {(['all', 'selected'] as const).map((sc) => {
                  const active = participationScope === sc;
                  return (
                    <Pressable
                      key={sc}
                      onPress={() => {
                        Keyboard.dismiss();
                        setParticipationScope(sc);
                      }}
                      style={[
                        styles.radioBtn,
                        {
                          backgroundColor: active ? primitives.violet900 : colors.bgElevated,
                          borderColor: active ? primitives.violet400 : colors.borderDefault,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? primitives.violet300 : primitives.neutral200,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {sc === 'all' ? 'All participants' : 'Selected participants'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {participationScope === 'selected' ? (
                <View style={{ gap: 6, marginTop: 6 }}>
                  {participants.map((p) => {
                    const checked = participantIds.includes(p.id);
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => toggleParticipant(p.id)}
                        style={[
                          styles.checkRow,
                          { borderColor: checked ? primitives.violet400 : primitives.neutral700 },
                        ]}
                      >
                        <Text style={{ color: primitives.neutral50, fontSize: 13, fontWeight: '600' }}>
                          {getParticipantDisplayName(p)}
                        </Text>
                        <View
                          style={[
                            styles.checkBox,
                            checked && { backgroundColor: primitives.violet500, borderColor: primitives.violet500 },
                          ]}
                        >
                          {checked ? <Check size={13} color={primitives.white} strokeWidth={3} /> : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>

            {/* Notes */}
            <View style={styles.field}>
              <Text style={styles.label}>Notes (optional)</Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                multiline
                placeholder="Logistical instructions..."
                placeholderTextColor={primitives.neutral400}
                style={[styles.input, { minHeight: 64, textAlignVertical: 'top' }]}
              />
            </View>
          </KeyboardAwareScrollView>

          <View style={styles.footer}>
            {editingActivity && onDelete ? (
              <Pressable
                onPress={() => {
                  Keyboard.dismiss();
                  setConfirmDialog('delete');
                }}
                style={styles.deleteBtn}
              >
                <Text style={styles.deleteBtnText}>Delete</Text>
              </Pressable>
            ) : (
              <Pressable onPress={onClose} style={styles.cancelBtn}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
            )}
            {editingActivity ? (
              <Pressable
                onPress={() => handleSubmit(false)}
                disabled={saving}
                style={[styles.saveBtn, saving && { opacity: 0.65 }]}
              >
                <Text style={styles.saveBtnText}>
                  {saving ? 'Saving...' : 'Save Changes'}
                </Text>
              </Pressable>
            ) : (
              <>
                <Pressable
                  onPress={() => handleSubmit(true)}
                  disabled={saving}
                  style={[styles.addAnotherBtn, saving && { opacity: 0.65 }]}
                >
                  <Text style={styles.addAnotherBtnText}>
                    {saving ? '...' : 'Save & + Next'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => handleSubmit(false)}
                  disabled={saving}
                  style={[styles.saveBtn, saving && { opacity: 0.65 }]}
                >
                  <Text style={styles.saveBtnText}>
                    {saving ? 'Saving...' : 'Save'}
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        </KeyboardAvoidingView>

        {confirmDialog ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
            <ModalBackdrop align="center" onPress={() => setConfirmDialog(null)}>
              <View
                style={[
                  styles.confirmDialog,
                  {
                    backgroundColor: modalSurfaceColors.background,
                    borderColor: modalSurfaceColors.border,
                  },
                ]}
              >
                <Text style={styles.confirmTitle}>
                  {confirmDialog === 'delete' ? 'Delete Activity' : 'Save the event?'}
                </Text>
                <Text style={styles.confirmMessage}>
                  {confirmDialog === 'delete'
                    ? `Delete "${editingActivity?.name ?? 'this activity'}"?`
                    : 'No details were entered for this activity. Confirm to finish and keep your saved itinerary — you can add or edit activities anytime.'}
                </Text>
                <View style={styles.confirmBtnRow}>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => setConfirmDialog(null)}
                    style={[styles.confirmBtn, styles.confirmBtnCancel]}
                  >
                    <Text style={styles.confirmBtnCancelText}>
                      {confirmDialog === 'delete' ? 'Cancel' : 'Keep editing'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => {
                      const mode = confirmDialog;
                      setConfirmDialog(null);
                      if (mode === 'delete' && editingActivity && onDelete) {
                        onDelete(editingActivity.id);
                      } else {
                        onClose();
                      }
                    }}
                    style={[
                      styles.confirmBtn,
                      confirmDialog === 'delete'
                        ? styles.confirmBtnDestructive
                        : styles.confirmBtnPrimary,
                    ]}
                  >
                    <Text
                      style={
                        confirmDialog === 'delete'
                          ? styles.confirmBtnDestructiveText
                          : styles.confirmBtnPrimaryText
                      }
                    >
                      {confirmDialog === 'delete' ? 'Delete' : 'Confirm'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </ModalBackdrop>
          </View>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fullScreen: {
    flex: 1,
  },
  confirmDialog: {
    width: '100%',
    maxWidth: 340,
    alignSelf: 'center',
    borderRadius: 24,
    borderWidth: 1.5,
    padding: 22,
    gap: 12,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.55,
    shadowRadius: 28,
    elevation: 24,
  },
  confirmTitle: {
    color: primitives.white,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  confirmMessage: {
    color: primitives.neutral100,
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 21,
  },
  confirmBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  confirmBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  confirmBtnCancel: {
    backgroundColor: '#3A3454',
    borderWidth: 1,
    borderColor: primitives.neutral600,
  },
  confirmBtnPrimary: {
    backgroundColor: primitives.cyan400,
  },
  confirmBtnDestructive: {
    backgroundColor: primitives.coral500,
  },
  confirmBtnCancelText: {
    color: primitives.neutral50,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  confirmBtnPrimaryText: {
    color: primitives.neutral950,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  confirmBtnDestructiveText: {
    color: primitives.white,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: primitives.neutral800,
  },
  backText: { color: primitives.cyan400, fontSize: 14, fontWeight: '700' },
  title: { color: primitives.neutral50, fontSize: 17, fontWeight: '800' },
  scrollBody: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 28,
    gap: 14,
  },
  field: { gap: 5 },
  row: { flexDirection: 'row', gap: 8 },
  label: { color: primitives.neutral200, fontSize: 12, fontWeight: '700' },
  input: {
    backgroundColor: primitives.neutral900,
    borderWidth: 1,
    borderColor: primitives.neutral700,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: primitives.neutral50,
    fontSize: 13,
  },
  inputError: { borderColor: primitives.coral500 },
  errText: { color: primitives.coral400, fontSize: 11, fontWeight: '600' },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  radioBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  checkRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.md,
    borderWidth: 1,
    backgroundColor: primitives.neutral900,
  },
  checkBox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: primitives.neutral600,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: primitives.neutral800,
    backgroundColor: primitives.neutral950,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radii.md,
    backgroundColor: primitives.neutral850,
    alignItems: 'center',
  },
  cancelBtnText: { color: primitives.neutral200, fontSize: 13, fontWeight: '700' },
  deleteBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: radii.md,
    backgroundColor: primitives.coral900,
    borderWidth: 1,
    borderColor: primitives.coral500,
    alignItems: 'center',
  },
  deleteBtnText: { color: primitives.coral400, fontSize: 13, fontWeight: '700' },
  saveBtn: {
    flex: 1.2,
    paddingVertical: 12,
    borderRadius: radii.md,
    backgroundColor: primitives.emerald500,
    alignItems: 'center',
  },
  saveBtnText: { color: primitives.neutral950, fontSize: 14, fontWeight: '800' },
  addAnotherBtn: {
    flex: 1.3,
    paddingVertical: 12,
    borderRadius: radii.md,
    backgroundColor: primitives.cyan900,
    borderWidth: 1,
    borderColor: primitives.cyan400,
    alignItems: 'center',
  },
  addAnotherBtnText: { color: primitives.cyan300, fontSize: 13, fontWeight: '800' },
});
