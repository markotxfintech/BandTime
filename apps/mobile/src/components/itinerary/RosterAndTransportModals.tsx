import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Check, X } from 'lucide-react-native';
import { ModalBackdrop } from '@/components/ModalBackdrop';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import {
  COMMON_EVENT_TIME_ZONES,
  DEFAULT_EVENT_TIME_ZONE,
  getParticipantDisplayName,
  TRAVEL_MODE_LABELS,
  VEHICLE_TYPE_LABELS,
} from '@/lib/itinerary';
import { primitives, radii } from '@/theme/tokens';
import type {
  BandEvent,
  EventDriver,
  EventParticipant,
  EventVehicle,
  EventVehicleType,
  TravelArrangementMode,
  TravelDirection,
} from '@/types/database';

const VEHICLE_TYPES: EventVehicleType[] = ['car', 'van', 'minibus', 'bus', 'truck', 'other'];
const TRAVEL_MODES: TravelArrangementMode[] = ['vehicle', 'own', 'other', 'unassigned'];

// =========================================================================
// 1. Edit Event Logistics Modal (Title, Route, Time Zone, Trip Notes)
// =========================================================================
export function EditEventLogisticsModal({
  visible,
  event,
  saving,
  onClose,
  onSave,
}: {
  visible: boolean;
  event: BandEvent;
  saving: boolean;
  onClose: () => void;
  onSave: (p: {
    title: string;
    departureCity: string;
    destinationCity: string;
    timeZone: string;
    logisticsNotes: string;
  }) => void;
}) {
  const [title, setTitle] = useState(event.title);
  const [departureCity, setDepartureCity] = useState(event.departure_city ?? '');
  const [destinationCity, setDestinationCity] = useState(event.destination_city ?? '');
  const [timeZone, setTimeZone] = useState(event.time_zone || DEFAULT_EVENT_TIME_ZONE);
  const [logisticsNotes, setLogisticsNotes] = useState(event.logistics_notes ?? '');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!visible) return;
    setTitle(event.title);
    setDepartureCity(event.departure_city ?? '');
    setDestinationCity(event.destination_city ?? '');
    setTimeZone(event.time_zone || DEFAULT_EVENT_TIME_ZONE);
    setLogisticsNotes(event.logistics_notes ?? '');
    setErr('');
  }, [visible, event]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <ModalBackdrop onPress={onClose}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.kavWrap}
        >
          <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Edit Event Details</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <X size={20} color={primitives.neutral200} />
            </Pressable>
          </View>
          <KeyboardAwareScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 11 }}>
            <View style={styles.field}>
              <Text style={styles.label}>Event name *</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                style={[styles.input, err ? styles.inputError : null]}
                placeholderTextColor={primitives.neutral400}
              />
              {err ? <Text style={styles.errText}>{err}</Text> : null}
            </View>
            <View style={styles.row}>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>Departure city</Text>
                <TextInput
                  value={departureCity}
                  onChangeText={setDepartureCity}
                  placeholder="Belgrade"
                  placeholderTextColor={primitives.neutral400}
                  style={styles.input}
                />
              </View>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>Destination city</Text>
                <TextInput
                  value={destinationCity}
                  onChangeText={setDestinationCity}
                  placeholder="Zagreb"
                  placeholderTextColor={primitives.neutral400}
                  style={styles.input}
                />
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Event time zone *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {COMMON_EVENT_TIME_ZONES.map((tz) => {
                  const active = timeZone === tz;
                  return (
                    <Pressable
                      key={tz}
                      onPress={() => setTimeZone(tz)}
                      style={[
                        styles.chip,
                        active && { backgroundColor: primitives.cyan900, borderColor: primitives.cyan400 },
                      ]}
                    >
                      <Text style={{ color: active ? primitives.cyan300 : primitives.neutral200, fontSize: 11, fontWeight: '700' }}>
                        {tz}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
            <View style={styles.field}>
              <Text style={[styles.label, { color: primitives.amber400 }]}>
                Trip notes / Important reminders
              </Text>
              <TextInput
                value={logisticsNotes}
                onChangeText={setLogisticsNotes}
                multiline
                placeholder="e.g. Bring passports, ATA Carnet docs, stage clothes..."
                placeholderTextColor={primitives.neutral400}
                style={[styles.input, { minHeight: 74, textAlignVertical: 'top', borderColor: 'rgba(245,158,11,0.5)' }]}
              />
            </View>
          </KeyboardAwareScrollView>
          <View style={styles.footer}>
            <Pressable onPress={onClose} style={styles.cancelBtn}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => {
                if (!title.trim()) {
                  setErr('Event name is required.');
                  return;
                }
                onSave({ title, departureCity, destinationCity, timeZone, logisticsNotes });
              }}
              disabled={saving}
              style={[styles.saveBtn, saving && { opacity: 0.65 }]}
            >
              <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save Changes'}</Text>
            </Pressable>
          </View>
          </View>
        </KeyboardAvoidingView>
      </ModalBackdrop>
    </Modal>
  );
}

// =========================================================================
// 2. Add / Edit Driver Modal
// =========================================================================
export function DriverModal({
  visible,
  editingDriver,
  participants,
  saving,
  onClose,
  onSave,
  onDelete,
}: {
  visible: boolean;
  editingDriver: EventDriver | null;
  participants: EventParticipant[];
  saving: boolean;
  onClose: () => void;
  onSave: (p: { fullName: string; phone: string; participantId: string | null }) => void;
  onDelete?: (driverId: string) => void;
}) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [participantId, setParticipantId] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ fullName?: string; phone?: string }>({});

  useEffect(() => {
    if (!visible) return;
    setErrors({});
    if (editingDriver) {
      setFullName(editingDriver.full_name);
      setPhone(editingDriver.phone);
      setParticipantId(editingDriver.participant_id);
    } else {
      setFullName('');
      setPhone('');
      setParticipantId(null);
    }
  }, [visible, editingDriver]);

  const handleSave = () => {
    const nextErr: { fullName?: string; phone?: string } = {};
    if (!fullName.trim()) nextErr.fullName = 'Driver full name is required.';
    if (!phone.trim()) nextErr.phone = 'Phone number is required.';
    if (Object.keys(nextErr).length > 0) {
      setErrors(nextErr);
      return;
    }
    onSave({ fullName, phone, participantId });
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <ModalBackdrop onPress={onClose}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.kavWrap}
        >
          <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>{editingDriver ? 'Edit Driver' : 'Add Driver'}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <X size={20} color={primitives.neutral200} />
            </Pressable>
          </View>
          <KeyboardAwareScrollView style={{ maxHeight: 440 }} contentContainerStyle={{ gap: 11 }}>
            <View style={styles.field}>
              <Text style={styles.label}>Full name *</Text>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="Driver full name"
                placeholderTextColor={primitives.neutral400}
                style={[styles.input, errors.fullName ? styles.inputError : null]}
              />
              {errors.fullName ? <Text style={styles.errText}>{errors.fullName}</Text> : null}
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Phone number *</Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                placeholder="+381 64 111 2222"
                placeholderTextColor={primitives.neutral400}
                style={[styles.input, errors.phone ? styles.inputError : null]}
              />
              {errors.phone ? <Text style={styles.errText}>{errors.phone}</Text> : null}
            </View>
            {participants.length > 0 ? (
              <View style={styles.field}>
                <Text style={styles.label}>Link to event participant (optional, avoids double-count)</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  <Pressable
                    onPress={() => setParticipantId(null)}
                    style={[
                      styles.chip,
                      participantId === null && { backgroundColor: primitives.cyan900, borderColor: primitives.cyan400 },
                    ]}
                  >
                    <Text style={{ color: primitives.neutral100, fontSize: 11, fontWeight: '700' }}>
                      External driver
                    </Text>
                  </Pressable>
                  {participants.map((p) => {
                    const active = participantId === p.id;
                    const pName = getParticipantDisplayName(p);
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => {
                          setParticipantId(p.id);
                          if (!fullName.trim()) setFullName(pName);
                        }}
                        style={[
                          styles.chip,
                          active && { backgroundColor: primitives.violet900, borderColor: primitives.violet400 },
                        ]}
                      >
                        <Text style={{ color: active ? primitives.violet300 : primitives.neutral200, fontSize: 11, fontWeight: '700' }}>
                          {pName}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}
          </KeyboardAwareScrollView>
          <View style={styles.footer}>
            {editingDriver && onDelete ? (
              <Pressable
                onPress={() =>
                  Alert.alert(
                    'Delete Driver',
                    `Delete "${editingDriver.full_name}"? Vehicles will be kept and driver links removed.`,
                    [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Delete Driver', style: 'destructive', onPress: () => onDelete(editingDriver.id) },
                    ]
                  )
                }
                style={styles.deleteBtn}
              >
                <Text style={styles.deleteBtnText}>Delete</Text>
              </Pressable>
            ) : (
              <Pressable onPress={onClose} style={styles.cancelBtn}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
            )}
            <Pressable onPress={handleSave} disabled={saving} style={styles.saveBtn}>
              <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save Driver'}</Text>
            </Pressable>
          </View>
          </View>
        </KeyboardAvoidingView>
      </ModalBackdrop>
    </Modal>
  );
}

// =========================================================================
// 3. Add / Edit Vehicle Modal
// =========================================================================
export function VehicleModal({
  visible,
  editingVehicle,
  drivers,
  affectedCount,
  saving,
  onClose,
  onSave,
  onDelete,
}: {
  visible: boolean;
  editingVehicle: EventVehicle | null;
  drivers: EventDriver[];
  affectedCount: number;
  saving: boolean;
  onClose: () => void;
  onSave: (p: {
    vehicleType: EventVehicleType;
    registration: string;
    makeModel: string;
    driverIds: string[];
  }) => void;
  onDelete?: (vehicleId: string) => void;
}) {
  const [vehicleType, setVehicleType] = useState<EventVehicleType>('van');
  const [registration, setRegistration] = useState('');
  const [makeModel, setMakeModel] = useState('');
  const [driverIds, setDriverIds] = useState<string[]>([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!visible) return;
    setErr('');
    if (editingVehicle) {
      setVehicleType(editingVehicle.vehicle_type);
      setRegistration(editingVehicle.registration);
      setMakeModel(editingVehicle.make_model ?? '');
      setDriverIds(editingVehicle.driver_ids ?? []);
    } else {
      setVehicleType('van');
      setRegistration('');
      setMakeModel('');
      setDriverIds([]);
    }
  }, [visible, editingVehicle]);

  const toggleDriver = (did: string) => {
    setDriverIds((prev) => (prev.includes(did) ? prev.filter((x) => x !== did) : [...prev, did]));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <ModalBackdrop onPress={onClose}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.kavWrap}
        >
          <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>{editingVehicle ? 'Edit Vehicle' : 'Add Vehicle'}</Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <X size={20} color={primitives.neutral200} />
            </Pressable>
          </View>
          <KeyboardAwareScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 11 }}>
            <View style={styles.field}>
              <Text style={styles.label}>Vehicle type *</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {VEHICLE_TYPES.map((vt) => {
                  const active = vt === vehicleType;
                  return (
                    <Pressable
                      key={vt}
                      onPress={() => setVehicleType(vt)}
                      style={[
                        styles.chip,
                        active && { backgroundColor: primitives.magenta900, borderColor: primitives.magenta500 },
                      ]}
                    >
                      <Text style={{ color: active ? primitives.magenta300 : primitives.neutral200, fontSize: 12, fontWeight: '700' }}>
                        {VEHICLE_TYPE_LABELS[vt]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Registration / license plate *</Text>
              <TextInput
                value={registration}
                onChangeText={setRegistration}
                autoCapitalize="characters"
                placeholder="e.g. BG-101-AA"
                placeholderTextColor={primitives.neutral400}
                style={[styles.input, err ? styles.inputError : null]}
              />
              {err ? <Text style={styles.errText}>{err}</Text> : null}
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>Make and model (optional)</Text>
              <TextInput
                value={makeModel}
                onChangeText={setMakeModel}
                placeholder="e.g. Mercedes Vito Tourer"
                placeholderTextColor={primitives.neutral400}
                style={styles.input}
              />
            </View>
            {drivers.length > 0 ? (
              <View style={styles.field}>
                <Text style={styles.label}>Assigned drivers (optional)</Text>
                <View style={{ gap: 6 }}>
                  {drivers.map((d) => {
                    const checked = driverIds.includes(d.id);
                    return (
                      <Pressable
                        key={d.id}
                        onPress={() => toggleDriver(d.id)}
                        style={[
                          styles.checkRow,
                          checked && { borderColor: primitives.cyan400 },
                        ]}
                      >
                        <Text style={{ color: primitives.neutral50, fontSize: 13, fontWeight: '600' }}>
                          {d.full_name}
                        </Text>
                        <View
                          style={[
                            styles.checkBox,
                            checked && { backgroundColor: primitives.cyan500, borderColor: primitives.cyan500 },
                          ]}
                        >
                          {checked ? <Check size={13} color={primitives.neutral950} strokeWidth={3} /> : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </KeyboardAwareScrollView>
          <View style={styles.footer}>
            {editingVehicle && onDelete ? (
              <Pressable
                onPress={() =>
                  Alert.alert(
                    'Delete Vehicle',
                    affectedCount > 0
                      ? `Delete ${editingVehicle.registration}? ${affectedCount} directional assignment(s) will be reset to Not Assigned. Drivers and participants will be kept.`
                      : `Delete ${editingVehicle.registration}? All drivers will be retained.`,
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete Vehicle',
                        style: 'destructive',
                        onPress: () => onDelete(editingVehicle.id),
                      },
                    ]
                  )
                }
                style={styles.deleteBtn}
              >
                <Text style={styles.deleteBtnText}>Delete</Text>
              </Pressable>
            ) : (
              <Pressable onPress={onClose} style={styles.cancelBtn}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                if (!registration.trim()) {
                  setErr('Registration / license plate is required.');
                  return;
                }
                onSave({ vehicleType, registration, makeModel, driverIds });
              }}
              disabled={saving}
              style={styles.saveBtn}
            >
              <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save Vehicle'}</Text>
            </Pressable>
          </View>
          </View>
        </KeyboardAvoidingView>
      </ModalBackdrop>
    </Modal>
  );
}

// =========================================================================
// 4. Add Guest / Edit Participant Travel Assignment Modal
// =========================================================================
export function ParticipantTravelModal({
  visible,
  editingParticipant,
  vehicles,
  saving,
  onClose,
  onSave,
  onRemove,
}: {
  visible: boolean;
  editingParticipant: EventParticipant | null; // null => Add Event-Only Guest/Crew
  vehicles: EventVehicle[];
  saving: boolean;
  onClose: () => void;
  onSave: (p: {
    guestFullName: string;
    eventRole: string;
    eventPhone: string;
    outboundMode: TravelArrangementMode;
    outboundVehicleId: string | null;
    outboundNotes: string;
    returnMode: TravelArrangementMode;
    returnVehicleId: string | null;
    returnNotes: string;
  }) => void;
  onRemove?: (participant: EventParticipant) => void;
}) {
  const isGuest = !editingParticipant || !editingParticipant.user_id;
  const [guestFullName, setGuestFullName] = useState('');
  const [eventRole, setEventRole] = useState('');
  const [eventPhone, setEventPhone] = useState('');
  const [outboundMode, setOutboundMode] = useState<TravelArrangementMode>('unassigned');
  const [outboundVehicleId, setOutboundVehicleId] = useState<string | null>(null);
  const [outboundNotes, setOutboundNotes] = useState('');
  const [returnMode, setReturnMode] = useState<TravelArrangementMode>('unassigned');
  const [returnVehicleId, setReturnVehicleId] = useState<string | null>(null);
  const [returnNotes, setReturnNotes] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!visible) return;
    setErr('');
    if (editingParticipant) {
      setGuestFullName(editingParticipant.guest_full_name ?? '');
      setEventRole(editingParticipant.event_role ?? '');
      setEventPhone(editingParticipant.event_phone ?? '');
      setOutboundMode(editingParticipant.outbound_mode ?? 'unassigned');
      setOutboundVehicleId(editingParticipant.outbound_vehicle_id ?? null);
      setOutboundNotes(editingParticipant.outbound_notes ?? '');
      setReturnMode(editingParticipant.return_mode ?? 'unassigned');
      setReturnVehicleId(editingParticipant.return_vehicle_id ?? null);
      setReturnNotes(editingParticipant.return_notes ?? '');
    } else {
      setGuestFullName('');
      setEventRole('');
      setEventPhone('');
      setOutboundMode('unassigned');
      setOutboundVehicleId(null);
      setOutboundNotes('');
      setReturnMode('unassigned');
      setReturnVehicleId(null);
      setReturnNotes('');
    }
  }, [visible, editingParticipant]);

  const renderDirectionSection = (
    label: string,
    mode: TravelArrangementMode,
    setMode: (m: TravelArrangementMode) => void,
    vehId: string | null,
    setVehId: (id: string | null) => void,
    notesVal: string,
    setNotesVal: (v: string) => void
  ) => (
    <View style={styles.dirBox}>
      <Text style={[styles.label, { color: primitives.cyan300 }]}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {TRAVEL_MODES.map((m) => {
          const active = mode === m;
          return (
            <Pressable
              key={m}
              onPress={() => {
                setMode(m);
                if (m !== 'vehicle') setVehId(null);
                else if (!vehId && vehicles[0]) setVehId(vehicles[0].id);
              }}
              style={[
                styles.chip,
                active && { backgroundColor: primitives.cyan900, borderColor: primitives.cyan400 },
              ]}
            >
              <Text style={{ color: active ? primitives.cyan300 : primitives.neutral200, fontSize: 11, fontWeight: '700' }}>
                {TRAVEL_MODE_LABELS[m]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {mode === 'vehicle' ? (
        vehicles.length === 0 ? (
          <Text style={styles.errText}>Add a vehicle in Transport tab first.</Text>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {vehicles.map((v) => {
              const active = vehId === v.id;
              return (
                <Pressable
                  key={v.id}
                  onPress={() => setVehId(v.id)}
                  style={[
                    styles.chip,
                    active && { backgroundColor: primitives.violet900, borderColor: primitives.violet400 },
                  ]}
                >
                  <Text style={{ color: active ? primitives.violet300 : primitives.neutral200, fontSize: 11, fontWeight: '700' }}>
                    {VEHICLE_TYPE_LABELS[v.vehicle_type]} · {v.registration}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )
      ) : null}
      <TextInput
        value={notesVal}
        onChangeText={setNotesVal}
        placeholder="Optional travel notes..."
        placeholderTextColor={primitives.neutral400}
        style={styles.input}
      />
    </View>
  );

  const handleSave = () => {
    if (isGuest && !guestFullName.trim()) {
      setErr('Full name is required for event-only participants.');
      return;
    }
    if (outboundMode === 'vehicle' && !outboundVehicleId) {
      setErr('Select an outbound vehicle or choose another outbound mode.');
      return;
    }
    if (returnMode === 'vehicle' && !returnVehicleId) {
      setErr('Select a return vehicle or choose another return mode.');
      return;
    }
    setErr('');
    onSave({
      guestFullName,
      eventRole,
      eventPhone,
      outboundMode,
      outboundVehicleId: outboundMode === 'vehicle' ? outboundVehicleId : null,
      outboundNotes,
      returnMode,
      returnVehicleId: returnMode === 'vehicle' ? returnVehicleId : null,
      returnNotes,
    });
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <ModalBackdrop onPress={onClose}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.kavWrap}
        >
          <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {editingParticipant
                ? `Edit ${getParticipantDisplayName(editingParticipant)}`
                : 'Add Guest / Crew'}
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <X size={20} color={primitives.neutral200} />
            </Pressable>
          </View>

          <KeyboardAwareScrollView style={{ maxHeight: 500 }} contentContainerStyle={{ gap: 11 }}>
            {isGuest ? (
              <View style={styles.field}>
                <Text style={styles.label}>Full name *</Text>
                <TextInput
                  value={guestFullName}
                  onChangeText={setGuestFullName}
                  placeholder="e.g. Guest technician / Sound engineer"
                  placeholderTextColor={primitives.neutral400}
                  style={styles.input}
                />
              </View>
            ) : null}
            <View style={styles.row}>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>Role / instrument</Text>
                <TextInput
                  value={eventRole}
                  onChangeText={setEventRole}
                  placeholder="e.g. FOH Engineer"
                  placeholderTextColor={primitives.neutral400}
                  style={styles.input}
                />
              </View>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={styles.label}>Event phone</Text>
                <TextInput
                  value={eventPhone}
                  onChangeText={setEventPhone}
                  keyboardType="phone-pad"
                  placeholder="+381..."
                  placeholderTextColor={primitives.neutral400}
                  style={styles.input}
                />
              </View>
            </View>

            {renderDirectionSection(
              'Outbound travel',
              outboundMode,
              setOutboundMode,
              outboundVehicleId,
              setOutboundVehicleId,
              outboundNotes,
              setOutboundNotes
            )}
            {renderDirectionSection(
              'Return travel',
              returnMode,
              setReturnMode,
              returnVehicleId,
              setReturnVehicleId,
              returnNotes,
              setReturnNotes
            )}

            {err ? <Text style={styles.errText}>{err}</Text> : null}
          </KeyboardAwareScrollView>

          <View style={styles.footer}>
            {editingParticipant && onRemove ? (
              <Pressable onPress={() => onRemove(editingParticipant)} style={styles.deleteBtn}>
                <Text style={styles.deleteBtnText}>Remove</Text>
              </Pressable>
            ) : (
              <Pressable onPress={onClose} style={styles.cancelBtn}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
            )}
            <Pressable onPress={handleSave} disabled={saving} style={styles.saveBtn}>
              <Text style={styles.saveBtnText}>
                {saving ? 'Saving...' : editingParticipant ? 'Save Changes' : 'Add Participant'}
              </Text>
            </Pressable>
          </View>
          </View>
        </KeyboardAvoidingView>
      </ModalBackdrop>
    </Modal>
  );
}

// =========================================================================
// 5. Manage Vehicle Passengers Modal (single source of truth -> updates participant directional fields)
// =========================================================================
export function ManagePassengersModal({
  visible,
  vehicle,
  participants,
  driverParticipantIds,
  saving,
  onClose,
  onApply,
}: {
  visible: boolean;
  vehicle: EventVehicle | null;
  participants: EventParticipant[];
  driverParticipantIds: Set<string>;
  saving: boolean;
  onClose: () => void;
  onApply: (direction: TravelDirection, selectedParticipantIds: string[]) => void;
}) {
  const [direction, setDirection] = useState<TravelDirection>('outbound');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!visible || !vehicle) return;
    const assigned = participants
      .filter((p) =>
        direction === 'outbound'
          ? p.outbound_mode === 'vehicle' && p.outbound_vehicle_id === vehicle.id
          : p.return_mode === 'vehicle' && p.return_vehicle_id === vehicle.id
      )
      .map((p) => p.id);
    setSelectedIds(assigned);
  }, [visible, vehicle, direction, participants]);

  if (!vehicle) return null;

  const toggle = (pid: string) => {
    setSelectedIds((prev) => (prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <ModalBackdrop onPress={onClose}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.kavWrap}
        >
          <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>
              Passengers • {VEHICLE_TYPE_LABELS[vehicle.vehicle_type]} {vehicle.registration}
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <X size={20} color={primitives.neutral200} />
            </Pressable>
          </View>
          <View style={styles.row}>
            {(['outbound', 'return'] as const).map((d) => {
              const active = direction === d;
              return (
                <Pressable
                  key={d}
                  onPress={() => setDirection(d)}
                  style={[
                    styles.radioBtn,
                    active && { backgroundColor: primitives.cyan900, borderColor: primitives.cyan400 },
                  ]}
                >
                  <Text style={{ color: active ? primitives.cyan300 : primitives.neutral200, fontSize: 12, fontWeight: '700' }}>
                    {d === 'outbound' ? 'Outbound' : 'Return'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 6 }}>
            {participants.map((p) => {
              const checked = selectedIds.includes(p.id);
              const isLinkedDriver = driverParticipantIds.has(p.id);
              return (
                <Pressable
                  key={p.id}
                  onPress={() => toggle(p.id)}
                  style={[styles.checkRow, checked && { borderColor: primitives.cyan400 }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: primitives.neutral50, fontSize: 13, fontWeight: '700' }}>
                      {getParticipantDisplayName(p)}
                    </Text>
                    {isLinkedDriver ? (
                      <Text style={{ color: primitives.amber400, fontSize: 10, fontWeight: '600' }}>
                        Assigned as driver (shown under Drivers, not double-counted)
                      </Text>
                    ) : null}
                  </View>
                  <View
                    style={[
                      styles.checkBox,
                      checked && { backgroundColor: primitives.cyan500, borderColor: primitives.cyan500 },
                    ]}
                  >
                    {checked ? <Check size={13} color={primitives.neutral950} strokeWidth={3} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={styles.footer}>
            <Pressable onPress={onClose} style={styles.cancelBtn}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => onApply(direction, selectedIds)}
              disabled={saving}
              style={styles.saveBtn}
            >
              <Text style={styles.saveBtnText}>
                {saving ? 'Saving...' : `Save ${direction === 'outbound' ? 'Outbound' : 'Return'}`}
              </Text>
            </Pressable>
          </View>
          </View>
        </KeyboardAvoidingView>
      </ModalBackdrop>
    </Modal>
  );
}

const styles = StyleSheet.create({
  kavWrap: {
    width: '100%',
    alignItems: 'center',
  },
  sheet: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    backgroundColor: '#2E2945',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(70,187,202,0.45)',
    padding: 18,
    gap: 12,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { color: primitives.neutral50, fontSize: 17, fontWeight: '800', flexShrink: 1 },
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
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: primitives.neutral700,
    backgroundColor: primitives.neutral900,
  },
  radioBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: primitives.neutral700,
    backgroundColor: primitives.neutral900,
    alignItems: 'center',
  },
  dirBox: {
    backgroundColor: 'rgba(21, 19, 32, 0.7)',
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: primitives.neutral800,
    padding: 11,
    gap: 8,
  },
  checkRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: primitives.neutral700,
    backgroundColor: primitives.neutral900,
    gap: 8,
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
  footer: { flexDirection: 'row', gap: 10, paddingTop: 4 },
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
    flex: 1.6,
    paddingVertical: 12,
    borderRadius: radii.md,
    backgroundColor: primitives.emerald500,
    alignItems: 'center',
  },
  saveBtnText: { color: primitives.neutral950, fontSize: 14, fontWeight: '800' },
});
