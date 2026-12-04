import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BandSwitcherBar } from '@/components/BandSwitcherBar';
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import {
  createEquipmentItem,
  fetchBandEquipmentInventory,
  fetchBandEquipmentValuation,
  fetchMyPersonalEquipment,
  revokeEquipmentBandAccess,
  shareEquipmentWithBand,
} from '@/api/phase4';
import { formatWeight } from '@/lib/repertoire';
import { queryKeys } from '@/lib/queryKeys';
import { en } from '@/i18n/en';
import { radii, spacing } from '@/theme/tokens';
import type { EquipmentCategory } from '@/types/database';

const CATEGORIES: ReadonlyArray<{ id: EquipmentCategory; label: string }> = [
  { id: 'instruments', label: 'Instruments' },
  { id: 'amplifiers', label: 'Amplifiers' },
  { id: 'audio_equipment', label: 'Audio' },
  { id: 'effects', label: 'Effects' },
  { id: 'accessories', label: 'Accessories' },
  { id: 'lighting', label: 'Lighting' },
];

export default function EquipmentScreen() {
  const { colors } = useTheme();
  const { user, bands, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const [view, setView] = useState<'band' | 'personal'>('band');
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<EquipmentCategory>('instruments');
  const [color, setColor] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [currency, setCurrency] = useState('EUR');
  const [notes, setNotes] = useState('');

  const { data: bandGear = [], isLoading: bandLoading } = useQuery({
    queryKey:
      userId && activeBandId
        ? queryKeys.bandEquipment(userId, activeBandId)
        : ['anon', 'band-equipment'],
    queryFn: () => fetchBandEquipmentInventory(activeBandId!),
    enabled: Boolean(userId && activeBandId),
  });

  const { data: valuation = [] } = useQuery({
    queryKey:
      userId && activeBandId
        ? [...queryKeys.bandEquipment(userId, activeBandId), 'valuation']
        : ['anon', 'valuation'],
    queryFn: () => fetchBandEquipmentValuation(activeBandId!),
    enabled: Boolean(userId && activeBandId),
  });

  const { data: personalGear = [], isLoading: personalLoading } = useQuery({
    queryKey: userId ? queryKeys.personalEquipment(userId) : ['anon', 'personal-equipment'],
    queryFn: () => fetchMyPersonalEquipment(userId!),
    enabled: Boolean(userId),
  });

  const invalidateGear = () => {
    if (userId) {
      queryClient.invalidateQueries({ queryKey: queryKeys.personalEquipment(userId) });
      if (activeBandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandEquipment(userId, activeBandId) });
      }
    }
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error('Sign in required');
      if (!name.trim()) throw new Error('Equipment name is required');
      const parsedWeight = weightKg.trim() ? Number(weightKg) : null;
      const parsedVal = estimatedValue.trim() ? Number(estimatedValue) : null;

      return createEquipmentItem({
        ownershipType: view === 'band' && activeBandId ? 'band' : 'personal',
        ownerUserId: view === 'personal' ? userId : null,
        ownerBandId: view === 'band' ? activeBandId : null,
        createdBy: userId,
        name,
        category,
        quantity: 1,
        color,
        weightKg: Number.isFinite(parsedWeight) ? parsedWeight : null,
        serialNumber,
        estimatedValue: Number.isFinite(parsedVal) ? parsedVal : null,
        currency,
        notes,
        shareBandIds: view === 'personal' && activeBandId ? [activeBandId] : [],
      });
    },
    onSuccess: () => {
      setName('');
      setColor('');
      setWeightKg('');
      setSerialNumber('');
      setEstimatedValue('');
      setNotes('');
      setShowForm(false);
      invalidateGear();
    },
    onError: (err: Error) => Alert.alert('Could not save gear', err.message),
  });

  const shareMutation = useMutation({
    mutationFn: ({ equipmentId, bandId }: { equipmentId: string; bandId: string }) =>
      shareEquipmentWithBand({ equipmentId, bandId, grantedBy: userId! }),
    onSuccess: () => invalidateGear(),
    onError: (err: Error) => Alert.alert('Could not share gear', err.message),
  });

  const revokeMutation = useMutation({
    mutationFn: (accessId: string) => revokeEquipmentBandAccess(accessId),
    onSuccess: () => invalidateGear(),
    onError: (err: Error) => Alert.alert('Could not revoke sharing', err.message),
  });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '600' }}>
            ‹ Back
          </Text>
        </Pressable>

        <BandSwitcherBar />

        <View style={styles.headerRow}>
          <Text style={[styles.h1, { color: colors.textPrimary }]}>{en.equipment.title}</Text>
          <Button
            label={showForm ? 'Close form' : en.equipment.addGear}
            variant={showForm ? 'ghost' : 'gradient'}
            onPress={() => setShowForm((s) => !s)}
          />
        </View>

        <View style={styles.tabRow}>
          {(['band', 'personal'] as const).map((t) => {
            const active = view === t;
            return (
              <Pressable
                key={t}
                onPress={() => setView(t)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.brandPrimarySubtle : colors.bgSurface,
                    borderColor: active ? colors.brandPrimary : colors.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? colors.brandPrimary : colors.textSecondary,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  {t === 'band' ? en.equipment.bandInventory : en.equipment.personalGear}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {showForm ? (
          <BentoCard borderColor={colors.brandSecondary}>
            <Text style={[styles.h2, { color: colors.textPrimary }]}>
              {view === 'band' ? 'Add band equipment' : 'Add personal equipment'}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>
              {en.equipment.maxPhotosHint} • Private serial and value stay hidden until you choose to share.
            </Text>

            <View style={styles.tabRow}>
              {CATEGORIES.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => setCategory(c.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor:
                        category === c.id ? colors.brandSecondarySubtle : colors.bgElevated,
                      borderColor: category === c.id ? colors.brandSecondary : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text style={{ color: colors.textPrimary, fontSize: 11 }}>{c.label}</Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Name (e.g. Fender Jazz Bass)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
            />
            <View style={styles.row}>
              <TextInput
                value={color}
                onChangeText={setColor}
                placeholder="Color (e.g. Sunburst)"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
              />
              <TextInput
                value={weightKg}
                onChangeText={setWeightKg}
                placeholder="Weight (kg)"
                keyboardType="decimal-pad"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
              />
            </View>
            <View style={styles.row}>
              <TextInput
                value={estimatedValue}
                onChangeText={setEstimatedValue}
                placeholder="Value (private)"
                keyboardType="decimal-pad"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1.5, backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
              />
              <TextInput
                value={currency}
                onChangeText={setCurrency}
                placeholder="EUR"
                maxLength={3}
                autoCapitalize="characters"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 0.7, backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
              />
            </View>
            <TextInput
              value={serialNumber}
              onChangeText={setSerialNumber}
              placeholder="Serial number (private, qty = 1)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
            />
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Note / identifying marks"
              placeholderTextColor={colors.textMuted}
              multiline
              style={[styles.input, { minHeight: 64, backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
            />
            <Button
              label="Save equipment"
              variant="success"
              onPress={() => createMutation.mutate()}
              loading={createMutation.isPending}
            />
          </BentoCard>
        ) : null}

        {view === 'band' ? (
          <>
            {valuation.length > 0 ? (
              <BentoCard>
                <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
                  Inventory weight & valuation
                </Text>
                <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '600' }}>
                  Total weight: {formatWeight(valuation[0]?.total_weight_kg ?? 0)}
                  {(valuation[0]?.missing_weight_count ?? 0) > 0
                    ? ` (${valuation[0]?.missing_weight_count} missing weight)`
                    : ''}
                </Text>
                {valuation
                  .filter((v) => v.currency)
                  .map((v) => (
                    <Text key={v.currency} style={{ color: colors.textSecondary, fontSize: 13 }}>
                      {v.currency} {Number(v.total_estimated_value ?? 0).toFixed(2)} ({v.valued_item_count}{' '}
                      items)
                    </Text>
                  ))}
              </BentoCard>
            ) : null}

            {bandLoading ? (
              <ActivityIndicator color={colors.brandSecondary} />
            ) : bandGear.length === 0 ? (
              <BentoCard>
                <Text style={{ color: colors.textMuted, fontSize: 14 }}>
                  No equipment listed for this band yet.
                </Text>
              </BentoCard>
            ) : (
              bandGear.map((item) => (
                <BentoCard key={item.equipment_id}>
                  <View style={styles.headerRow}>
                    <Text style={{ color: colors.brandSecondary, fontSize: 11, fontWeight: '700' }}>
                      {item.category.replace('_', ' ')} • {item.owner_display_name}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                      Qty {item.quantity} • {formatWeight(item.weight_kg)}
                    </Text>
                  </View>
                  <Text style={[styles.h2, { color: colors.textPrimary }]}>{item.name}</Text>
                  {item.color || item.brand || item.model ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                      {[item.brand, item.model, item.color].filter(Boolean).join(' • ')}
                    </Text>
                  ) : null}
                  {item.notes ? (
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>{item.notes}</Text>
                  ) : null}
                  {item.serial_number || item.estimated_value ? (
                    <Text style={{ color: colors.brandAccent, fontSize: 12, fontWeight: '600' }}>
                      {item.serial_number ? `S/N: ${item.serial_number}` : ''}
                      {item.serial_number && item.estimated_value ? ' • ' : ''}
                      {item.estimated_value ? `${item.currency ?? 'EUR'} ${item.estimated_value}` : ''}
                    </Text>
                  ) : null}
                </BentoCard>
              ))
            )}
          </>
        ) : personalLoading ? (
          <ActivityIndicator color={colors.brandPrimary} />
        ) : personalGear.length === 0 ? (
          <BentoCard>
            <Text style={{ color: colors.textMuted, fontSize: 14 }}>
              No personal equipment saved yet. Add your gear once and share it with any of your bands.
            </Text>
          </BentoCard>
        ) : (
          personalGear.map((item) => {
            const accesses = (item.band_access ?? []) as Array<{
              id: string;
              band_id: string;
              revoked_at: string | null;
            }>;
            const activeAccesses = accesses.filter((a) => !a.revoked_at);
            return (
              <BentoCard key={item.id}>
                <Text style={[styles.h2, { color: colors.textPrimary }]}>{item.name}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {[item.color, formatWeight(item.weight_kg)].filter(Boolean).join(' • ')}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '600' }}>
                  {en.equipment.shareWithBands}
                </Text>
                <View style={styles.tabRow}>
                  {bands.map((b) => {
                    const active = activeAccesses.find((a) => a.band_id === b.band_id);
                    return (
                      <Pressable
                        key={b.band_id}
                        onPress={() =>
                          active
                            ? revokeMutation.mutate(active.id)
                            : shareMutation.mutate({ equipmentId: item.id, bandId: b.band_id })
                        }
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active
                              ? colors.statusSuccessBg
                              : colors.bgElevated,
                            borderColor: active ? colors.statusSuccess : colors.borderSubtle,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: active ? colors.statusSuccess : colors.textSecondary,
                            fontSize: 12,
                            fontWeight: '600',
                          }}
                        >
                          {active ? `✓ ${b.band.name}` : `+ ${b.band.name}`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </BentoCard>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 48, gap: spacing.lg },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  h1: { fontSize: 22, fontWeight: '700' },
  h2: { fontSize: 16, fontWeight: '700' },
  tabRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radii.full, borderWidth: 1 },
  row: { flexDirection: 'row', gap: spacing.sm },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 14,
  },
});
