import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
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
import { BentoCard } from '@/components/BentoCard';
import { Button } from '@/components/Button';
import { createCommunityStudio, searchRehearsalStudios } from '@/api/phase4';
import { queryKeys } from '@/lib/queryKeys';
import { en } from '@/i18n/en';
import { radii, spacing } from '@/theme/tokens';
import type { RehearsalStudio } from '@/types/database';

export default function RehearsalStudiosScreen() {
  const { colors } = useTheme();
  const { user } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const [region, setRegion] = useState('');
  const [city, setCity] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [searchText, setSearchText] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  // Add unlisted community studio form state
  const [newName, setNewName] = useState('');
  const [newRegion, setNewRegion] = useState('Serbia');
  const [newCity, setNewCity] = useState('Belgrade');
  const [newArea, setNewArea] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRate, setNewRate] = useState('');
  const [newBackline, setNewBackline] = useState('');

  // Load unfiltered directory once to populate cascading Region -> Town -> Part-of-town chips
  const { data: allStudios = [] } = useQuery({
    queryKey: queryKeys.rehearsalStudios('', '', '', ''),
    queryFn: () => searchRehearsalStudios({}),
    enabled: Boolean(userId),
  });

  const {
    data: filteredStudios = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: queryKeys.rehearsalStudios(region, city, neighborhood, searchText),
    queryFn: () =>
      searchRehearsalStudios({
        countryRegion: region,
        city,
        neighborhood,
        query: searchText,
      }),
    enabled: Boolean(userId),
  });

  const regions = useMemo(
    () => Array.from(new Set(allStudios.map((s) => s.country_region))).sort(),
    [allStudios]
  );

  const cities = useMemo(
    () =>
      Array.from(
        new Set(
          allStudios
            .filter((s) => !region || s.country_region === region)
            .map((s) => s.city)
        )
      ).sort(),
    [allStudios, region]
  );

  const areas = useMemo(
    () =>
      Array.from(
        new Set(
          allStudios
            .filter(
              (s) =>
                (!region || s.country_region === region) &&
                (!city || s.city === city) &&
                Boolean(s.neighborhood)
            )
            .map((s) => s.neighborhood as string)
        )
      ).sort(),
    [allStudios, region, city]
  );

  const addMutation = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error('Sign in required');
      if (!newName.trim() || !newRegion.trim() || !newCity.trim()) {
        throw new Error('Studio name, region, and town are required');
      }
      const parsedRate = newRate.trim() ? Number(newRate) : null;
      return createCommunityStudio({
        createdBy: userId,
        name: newName,
        countryRegion: newRegion,
        city: newCity,
        neighborhood: newArea,
        address: newAddress,
        phone: newPhone,
        hourlyRate: Number.isFinite(parsedRate) ? parsedRate : null,
        currency: 'EUR',
        backlineNotes: newBackline,
      });
    },
    onSuccess: () => {
      setNewName('');
      setNewArea('');
      setNewAddress('');
      setNewPhone('');
      setNewRate('');
      setNewBackline('');
      setShowAddForm(false);
      queryClient.invalidateQueries({ queryKey: ['rehearsal-studios'] });
      refetch();
      Alert.alert('Studio added', 'Your rehearsal studio is now available to all BandTime bands.');
    },
    onError: (err: Error) => Alert.alert('Could not add studio', err.message),
  });

  const openMaps = (studio: RehearsalStudio) => {
    const url =
      studio.map_url ??
      `https://www.openstreetmap.org/search?query=${encodeURIComponent(
        [studio.name, studio.address, studio.city, studio.country_region].filter(Boolean).join(', ')
      )}`;
    Linking.openURL(url);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '600' }}>
            ‹ Back
          </Text>
        </Pressable>

        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.h1, { color: colors.textPrimary }]}>{en.studios.title}</Text>
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>
              OpenStreetMap + BandTime community directory shared across all bands
            </Text>
          </View>
          <Button
            label={showAddForm ? 'Close' : en.studios.addUnlisted}
            variant={showAddForm ? 'ghost' : 'gradient'}
            onPress={() => setShowAddForm((v) => !v)}
          />
        </View>

        {showAddForm ? (
          <BentoCard borderColor={colors.brandSecondary}>
            <Text style={[styles.h2, { color: colors.textPrimary }]}>Add unlisted studio</Text>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="Studio name"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
            />
            <View style={styles.row}>
              <TextInput
                value={newRegion}
                onChangeText={setNewRegion}
                placeholder="Region / country"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
              />
              <TextInput
                value={newCity}
                onChangeText={setNewCity}
                placeholder="Town / city"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
              />
            </View>
            <View style={styles.row}>
              <TextInput
                value={newArea}
                onChangeText={setNewArea}
                placeholder="Part of town / area"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 1.2, backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
              />
              <TextInput
                value={newRate}
                onChangeText={setNewRate}
                placeholder="EUR / hr"
                keyboardType="decimal-pad"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { flex: 0.8, backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
              />
            </View>
            <TextInput
              value={newAddress}
              onChangeText={setNewAddress}
              placeholder="Street address"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
            />
            <TextInput
              value={newPhone}
              onChangeText={setNewPhone}
              placeholder="Phone number (optional)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
            />
            <TextInput
              value={newBackline}
              onChangeText={setNewBackline}
              placeholder="Backline / drums / amps notes"
              placeholderTextColor={colors.textMuted}
              multiline
              style={[styles.input, { minHeight: 60, backgroundColor: colors.bgElevated, borderColor: colors.borderDefault, color: colors.textPrimary }]}
            />
            <Button
              label="Publish studio"
              variant="success"
              onPress={() => addMutation.mutate()}
              loading={addMutation.isPending}
            />
          </BentoCard>
        ) : null}

        {/* Cascading Region -> Town -> Part of town filter card */}
        <BentoCard>
          <TextInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Search studio name, address, or backline..."
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              {
                backgroundColor: colors.bgElevated,
                borderColor: colors.borderDefault,
                color: colors.textPrimary,
              },
            ]}
          />

          <Text style={[styles.filterLabel, { color: colors.textMuted }]}>{en.studios.region}</Text>
          <View style={styles.chipRow}>
            <Pressable
              onPress={() => {
                setRegion('');
                setCity('');
                setNeighborhood('');
              }}
              style={[
                styles.chip,
                {
                  backgroundColor: !region ? colors.brandSecondarySubtle : colors.bgElevated,
                  borderColor: !region ? colors.brandSecondary : colors.borderSubtle,
                },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 12 }}>All regions</Text>
            </Pressable>
            {regions.map((r) => (
              <Pressable
                key={r}
                onPress={() => {
                  setRegion(r);
                  setCity('');
                  setNeighborhood('');
                }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: region === r ? colors.brandSecondarySubtle : colors.bgElevated,
                    borderColor: region === r ? colors.brandSecondary : colors.borderSubtle,
                  },
                ]}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 12 }}>{r}</Text>
              </Pressable>
            ))}
          </View>

          {cities.length > 0 ? (
            <>
              <Text style={[styles.filterLabel, { color: colors.textMuted }]}>{en.studios.town}</Text>
              <View style={styles.chipRow}>
                <Pressable
                  onPress={() => {
                    setCity('');
                    setNeighborhood('');
                  }}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: !city ? colors.brandPrimarySubtle : colors.bgElevated,
                      borderColor: !city ? colors.brandPrimary : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text style={{ color: colors.textPrimary, fontSize: 12 }}>All towns</Text>
                </Pressable>
                {cities.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => {
                      setCity(c);
                      setNeighborhood('');
                    }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: city === c ? colors.brandPrimarySubtle : colors.bgElevated,
                        borderColor: city === c ? colors.brandPrimary : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text style={{ color: colors.textPrimary, fontSize: 12 }}>{c}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}

          {areas.length > 0 ? (
            <>
              <Text style={[styles.filterLabel, { color: colors.textMuted }]}>
                {en.studios.neighborhood}
              </Text>
              <View style={styles.chipRow}>
                <Pressable
                  onPress={() => setNeighborhood('')}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: !neighborhood ? colors.brandVioletSubtle : colors.bgElevated,
                      borderColor: !neighborhood ? colors.brandViolet : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text style={{ color: colors.textPrimary, fontSize: 12 }}>All areas</Text>
                </Pressable>
                {areas.map((a) => (
                  <Pressable
                    key={a}
                    onPress={() => setNeighborhood(a)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor:
                          neighborhood === a ? colors.brandVioletSubtle : colors.bgElevated,
                        borderColor: neighborhood === a ? colors.brandViolet : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text style={{ color: colors.textPrimary, fontSize: 12 }}>{a}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
        </BentoCard>

        {isLoading ? (
          <ActivityIndicator color={colors.brandSecondary} />
        ) : filteredStudios.length === 0 ? (
          <BentoCard>
            <Text style={{ color: colors.textMuted, fontSize: 14 }}>
              No rehearsal studios match these filters. Tap “{en.studios.addUnlisted}” to contribute one!
            </Text>
          </BentoCard>
        ) : (
          filteredStudios.map((studio) => (
            <BentoCard key={studio.id}>
              <View style={styles.headerRow}>
                <Text style={{ color: colors.brandSecondary, fontSize: 11, fontWeight: '700' }}>
                  {[studio.country_region, studio.city, studio.neighborhood]
                    .filter(Boolean)
                    .join(' • ')}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '700' }}>
                  {studio.source === 'community' ? 'COMMUNITY' : 'OPENSTREETMAP'}
                </Text>
              </View>

              <Text style={[styles.h2, { color: colors.textPrimary }]}>{studio.name}</Text>
              {studio.address ? (
                <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{studio.address}</Text>
              ) : null}
              {studio.hourly_rate !== null ? (
                <Text style={{ color: colors.brandAccent, fontSize: 13, fontWeight: '700' }}>
                  {studio.currency ?? 'EUR'} {studio.hourly_rate}/hr
                  {studio.room_count ? ` • ${studio.room_count} rooms` : ''}
                </Text>
              ) : null}
              {studio.backline_notes ? (
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>{studio.backline_notes}</Text>
              ) : null}

              <View style={styles.row}>
                <Button
                  label={en.studios.openInMaps}
                  variant="secondary"
                  onPress={() => openMaps(studio)}
                  style={{ flex: 1 }}
                />
                <Button
                  label={en.studios.useForEvent}
                  variant="ghost"
                  onPress={() => router.push('/event/new?mode=event')}
                  style={{ flex: 1 }}
                />
              </View>
            </BentoCard>
          ))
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
  filterLabel: { fontSize: 11, fontWeight: '700', marginTop: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: radii.full, borderWidth: 1 },
  row: { flexDirection: 'row', gap: spacing.sm },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: 14,
  },
});
