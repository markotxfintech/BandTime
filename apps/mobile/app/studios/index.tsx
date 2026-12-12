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
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { createCommunityStudio, searchRehearsalStudios } from '@/api/phase4';
import { queryKeys } from '@/lib/queryKeys';
import { gradients, primitives, radii, spacing } from '@/theme/tokens';
import type { RehearsalStudio } from '@/types/database';

type StudioMode = 'directory' | 'detail' | 'add';

export default function RehearsalStudiosScreen() {
  const { colors } = useTheme();
  const { t, tr } = useI18n();
  const { user } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;

  const [mode, setMode] = useState<StudioMode>('directory');
  const [selectedStudio, setSelectedStudio] = useState<RehearsalStudio | null>(null);

  const [region, setRegion] = useState('');
  const [city, setCity] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [searchText, setSearchText] = useState('');

  // Add unlisted community studio form state (Figma 09.3)
  const [newName, setNewName] = useState('');
  const [newRegion, setNewRegion] = useState('Serbia');
  const [newCity, setNewCity] = useState('Belgrade');
  const [newArea, setNewArea] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRate, setNewRate] = useState('');
  const [newBackline, setNewBackline] = useState('');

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
      setMode('directory');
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
    void Linking.openURL(url);
  };

  // =========================================================================
  // 09.2 STUDIO DETAIL & SELECT
  // =========================================================================
  if (mode === 'detail' && selectedStudio) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.topBar}>
            <Pressable
              onPress={() => {
                setSelectedStudio(null);
                setMode('directory');
              }}
            >
              <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
                ← {tr('Back', 'Nazad')}
              </Text>
            </Pressable>
            <View style={[styles.pillBadge, { backgroundColor: primitives.violet900 }]}>
              <Text style={{ color: primitives.violet300, fontSize: 11, fontWeight: '700' }}>
                {tr('All bands', 'Svi bendovi')}
              </Text>
            </View>
          </View>

          {/* Cyan-bordered Hero Card (Figma 09.2) */}
          <View
            style={[
              styles.heroCard,
              {
                backgroundColor: colors.bgSurface,
                borderColor: 'rgba(70, 187, 202, 0.75)',
              },
            ]}
          >
            <View style={styles.pillRow}>
              <View style={[styles.pillBadge, { backgroundColor: primitives.yellow900 }]}>
                <Text style={{ color: primitives.yellow300, fontSize: 11, fontWeight: '700' }}>
                  {selectedStudio.source === 'community' ? 'Community ★' : 'Verified ★'}
                </Text>
              </View>
              <View style={[styles.pillBadge, { backgroundColor: primitives.emerald900 }]}>
                <Text style={{ color: primitives.emerald400, fontSize: 11, fontWeight: '700' }}>
                  Shared directory
                </Text>
              </View>
            </View>

            <Text style={[styles.heroTitle, { color: colors.textPrimary }]}>
              {selectedStudio.name}
            </Text>
            <Text style={{ color: colors.brandSecondary, fontSize: 13, fontWeight: '600' }}>
              {[selectedStudio.address, selectedStudio.neighborhood, selectedStudio.city]
                .filter(Boolean)
                .join(', ')}
            </Text>

            <View style={styles.quickActionRow}>
              <Pressable
                onPress={() => {
                  if (selectedStudio.phone) {
                    void Linking.openURL(`tel:${selectedStudio.phone}`);
                  } else {
                    Alert.alert('No phone listed', 'This studio has no booking phone saved yet.');
                  }
                }}
                style={[styles.quickBtn, { backgroundColor: colors.bgElevated }]}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700' }}>
                  {tr('Call studio', 'Pozovi studio')}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => openMaps(selectedStudio)}
                style={[styles.quickBtn, { backgroundColor: colors.bgElevated }]}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700' }}>
                  {tr('Open in maps', 'Otvori mapu')}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (selectedStudio.website_url) {
                    void Linking.openURL(selectedStudio.website_url);
                  } else {
                    openMaps(selectedStudio);
                  }
                }}
                style={[styles.quickBtn, { backgroundColor: colors.bgElevated }]}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700' }}>
                  {tr('Website', 'Veb-sajt')}
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Musician & room details Card (Figma 09.2) */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.brandSecondary, fontSize: 13, fontWeight: '700' }}>
              Musician & room details
            </Text>

            <View style={styles.detailBlock}>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>Backline</Text>
              <Text style={{ color: colors.textPrimary, fontSize: 13, lineHeight: 19 }}>
                {selectedStudio.backline_notes || 'Contact studio for drums, amps, and PA setup.'}
              </Text>
            </View>

            <View style={styles.detailBlock}>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>Hourly rate</Text>
              <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
                {selectedStudio.hourly_rate != null
                  ? `Approx. ${selectedStudio.currency ?? 'EUR'} ${selectedStudio.hourly_rate} / hour`
                  : 'Contact studio for rates'}
              </Text>
            </View>

            <View style={styles.detailBlock}>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>Rooms</Text>
              <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
                {selectedStudio.room_count
                  ? `${selectedStudio.room_count} soundproof room${selectedStudio.room_count === 1 ? '' : 's'}`
                  : 'Standard rehearsal rooms'}
              </Text>
            </View>

            <View style={styles.detailBlock}>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>Area</Text>
              <Text style={{ color: colors.textPrimary, fontSize: 13 }}>
                {[selectedStudio.neighborhood, selectedStudio.city, selectedStudio.country_region]
                  .filter(Boolean)
                  .join(' • ')}
              </Text>
            </View>
          </View>

          {/* Glowing Emerald + Magenta→Violet CTAs (Figma 09.2) */}
          <Pressable
            onPress={() => router.push('/event/new?mode=event')}
            style={styles.emeraldCta}
          >
            <Text style={styles.emeraldCtaText}>{tr('Use for rehearsal / event', 'Koristi za probu / događaj')}</Text>
          </Pressable>

          <Pressable onPress={() => router.push('/poll/new')}>
            <LinearGradient
              colors={[...gradients.stageNeon]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.gradientCta}
            >
              <Text style={styles.gradientCtaText}>{tr('Add as poll location option', 'Dodaj kao lokaciju u glasanju')}</Text>
            </LinearGradient>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // =========================================================================
  // 09.3 ADD UNLISTED STUDIO
  // =========================================================================
  if (mode === 'add') {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        <KeyboardAwareScrollView contentContainerStyle={styles.content}>
            <View style={styles.topBar}>
              <Pressable onPress={() => setMode('directory')}>
                <Text style={{ color: colors.textMuted, fontSize: 14, fontWeight: '600' }}>
                  Cancel
                </Text>
              </Pressable>
              <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
                Add studio
              </Text>
              <View style={[styles.pillBadge, { backgroundColor: primitives.violet900 }]}>
                <Text style={{ color: primitives.violet300, fontSize: 11, fontWeight: '700' }}>
                  Community
                </Text>
              </View>
            </View>

            {/* Teal Info Banner (Figma 09.3) */}
            <View
              style={[
                styles.infoBanner,
                { backgroundColor: primitives.cyan900, borderColor: 'rgba(70, 187, 202, 0.5)' },
              ]}
            >
              <Text style={{ color: primitives.cyan300, fontSize: 12, lineHeight: 18 }}>
                Studio missing from the list? Add it once so all BandTime bands in your city can
                find it.
              </Text>
            </View>

            <View style={styles.field}>
              <View style={styles.labelRow}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>Studio name*</Text>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>Required</Text>
              </View>
              <TextInput
                value={newName}
                onChangeText={setNewName}
                placeholder="Basement Groove Room"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
            </View>

            <View style={styles.row}>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>Region / country*</Text>
                <TextInput
                  value={newRegion}
                  onChangeText={setNewRegion}
                  placeholder="Serbia"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.bgSurface,
                      borderColor: colors.borderDefault,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>
              <View style={[styles.field, { flex: 1 }]}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>Town / city*</Text>
                <TextInput
                  value={newCity}
                  onChangeText={setNewCity}
                  placeholder="Belgrade"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.bgSurface,
                      borderColor: colors.borderDefault,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>
            </View>

            <View style={styles.field}>
              <View style={styles.labelRow}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>Part of town / area*</Text>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>Neighborhood</Text>
              </View>
              <TextInput
                value={newArea}
                onChangeText={setNewArea}
                placeholder="Zemun / Savamala"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
            </View>

            <View style={styles.field}>
              <View style={styles.labelRow}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>Street address</Text>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>Optional</Text>
              </View>
              <TextInput
                value={newAddress}
                onChangeText={setNewAddress}
                placeholder="Glavna 28, courtyard entrance"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
            </View>

            <View style={styles.row}>
              <View style={[styles.field, { flex: 1.3 }]}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>Booking phone</Text>
                <TextInput
                  value={newPhone}
                  onChangeText={setNewPhone}
                  placeholder="+381 64 555 0192"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.bgSurface,
                      borderColor: colors.borderDefault,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>
              <View style={[styles.field, { flex: 0.9 }]}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>Approx. rate</Text>
                <TextInput
                  value={newRate}
                  onChangeText={setNewRate}
                  keyboardType="decimal-pad"
                  placeholder="EUR 15/h"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.bgSurface,
                      borderColor: colors.borderDefault,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>
            </View>

            <View style={styles.field}>
              <View style={styles.labelRow}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>
                  Backline & room notes
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>Gear & parking</Text>
              </View>
              <TextInput
                value={newBackline}
                onChangeText={setNewBackline}
                placeholder="Pearl drum kit, 2 guitar amps, bass amp, PA with 4 mics..."
                placeholderTextColor={colors.textMuted}
                multiline
                style={[
                  styles.multilineInput,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: colors.borderDefault,
                    color: colors.textPrimary,
                  },
                ]}
              />
            </View>

            <Pressable
              onPress={() => addMutation.mutate()}
              disabled={addMutation.isPending}
              style={[styles.emeraldCta, addMutation.isPending && { opacity: 0.7 }]}
            >
              <Text style={styles.emeraldCtaText}>
                {addMutation.isPending ? 'Publishing...' : 'Add to BandTime directory'}
              </Text>
            </Pressable>
        </KeyboardAwareScrollView>
      </SafeAreaView>
    );
  }

  // =========================================================================
  // 09.1 REHEARSAL STUDIOS DIRECTORY
  // =========================================================================
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <View style={styles.fixedHeader}>
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={() => router.back()}
          hitSlop={{ top: 10, bottom: 12, left: 12, right: 16 }}
        >
          <Text style={{ color: colors.brandSecondary, fontSize: 15, fontWeight: '700' }}>
            ← {tr('Back', 'Nazad')}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.titleActionRow}>
          <Text style={[styles.h1, { color: colors.textPrimary, flex: 1 }]}>{t.studios.title}</Text>
          <TouchableOpacity
            activeOpacity={0.8}
            hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
            onPress={() => setMode('add')}
            style={[
              styles.suggestPill,
              { backgroundColor: primitives.cyan900, borderColor: 'rgba(70,187,202,0.55)' },
            ]}
          >
            <Text style={{ color: primitives.cyan300, fontSize: 13, fontWeight: '700' }}>
              + {tr('Suggest studio', 'Predloži studio')}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Filter Card matching Figma 09.1 */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <TextInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder={tr('Search studio name, area, or backline...', 'Pretraži naziv studija, kraj ili opremu...')}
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

          <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '700' }}>
            {tr('Region / country', 'Region / država')}
          </Text>
          <View style={styles.chipRow}>
            <Pressable
              onPress={() => {
                setRegion('');
                setCity('');
                setNeighborhood('');
              }}
              style={[
                styles.filterChip,
                {
                  backgroundColor: !region ? primitives.cyan900 : colors.bgElevated,
                  borderColor: !region ? primitives.cyan500 : colors.borderSubtle,
                },
              ]}
            >
              <Text
                style={{
                  color: !region ? primitives.cyan300 : colors.textSecondary,
                  fontSize: 12,
                  fontWeight: '600',
                }}
              >
                {tr('All regions', 'Svi regioni')}
              </Text>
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
                  styles.filterChip,
                  {
                    backgroundColor: region === r ? primitives.cyan900 : colors.bgElevated,
                    borderColor: region === r ? primitives.cyan500 : colors.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={{
                    color: region === r ? primitives.cyan300 : colors.textSecondary,
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  {r}
                </Text>
              </Pressable>
            ))}
          </View>

          {cities.length > 0 ? (
            <>
              <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '700' }}>
                Town / city
              </Text>
              <View style={styles.chipRow}>
                <Pressable
                  onPress={() => {
                    setCity('');
                    setNeighborhood('');
                  }}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: !city ? primitives.magenta900 : colors.bgElevated,
                      borderColor: !city ? colors.brandPrimary : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: !city ? primitives.magenta300 : colors.textSecondary,
                      fontSize: 12,
                      fontWeight: '600',
                    }}
                  >
                    All towns
                  </Text>
                </Pressable>
                {cities.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => {
                      setCity(c);
                      setNeighborhood('');
                    }}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: city === c ? primitives.magenta900 : colors.bgElevated,
                        borderColor: city === c ? colors.brandPrimary : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: city === c ? primitives.magenta300 : colors.textSecondary,
                        fontSize: 12,
                        fontWeight: '600',
                      }}
                    >
                      {c}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}

          {areas.length > 0 ? (
            <>
              <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '700' }}>
                Part of town / area
              </Text>
              <View style={styles.chipRow}>
                <Pressable
                  onPress={() => setNeighborhood('')}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: !neighborhood ? primitives.violet900 : colors.bgElevated,
                      borderColor: !neighborhood ? primitives.violet400 : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: !neighborhood ? primitives.violet300 : colors.textSecondary,
                      fontSize: 12,
                      fontWeight: '600',
                    }}
                  >
                    All areas
                  </Text>
                </Pressable>
                {areas.map((a) => (
                  <Pressable
                    key={a}
                    onPress={() => setNeighborhood(a)}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor:
                          neighborhood === a ? primitives.violet900 : colors.bgElevated,
                        borderColor: neighborhood === a ? primitives.violet400 : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: neighborhood === a ? primitives.violet300 : colors.textSecondary,
                        fontSize: 12,
                        fontWeight: '600',
                      }}
                    >
                      {a}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
        </View>

        {/* Count Row (Figma 09.1) */}
        <View style={styles.countRow}>
          <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
            {filteredStudios.length} studio{filteredStudios.length === 1 ? '' : 's'} found
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 11 }}>OpenStreetMap + Community</Text>
        </View>

        {isLoading ? (
          <ActivityIndicator color={colors.brandSecondary} style={{ marginTop: 24 }} />
        ) : filteredStudios.length === 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              No studios match these filters. Tap “+ Suggest studio” to add yours!
            </Text>
          </View>
        ) : (
          filteredStudios.map((studio) => (
            <Pressable
              key={studio.id}
              onPress={() => {
                setSelectedStudio(studio);
                setMode('detail');
              }}
              style={[
                styles.studioCard,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
              ]}
            >
              <View style={styles.studioTopRow}>
                <Text
                  style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '700', flex: 1 }}
                  numberOfLines={1}
                >
                  {studio.name}
                </Text>
                <View style={[styles.ratingPill, { backgroundColor: primitives.yellow900 }]}>
                  <Text style={{ color: primitives.yellow300, fontSize: 11, fontWeight: '800' }}>
                    {studio.source === 'community' ? 'Community ★' : '4.8 ★'}
                  </Text>
                </View>
              </View>

              <Text style={{ color: colors.textMuted, fontSize: 12 }} numberOfLines={1}>
                {[studio.neighborhood, studio.city, studio.address].filter(Boolean).join(' • ')}
              </Text>

              <View style={styles.studioBottomRow}>
                <View style={styles.pillRow}>
                  {studio.room_count ? (
                    <View style={[styles.miniTag, { backgroundColor: colors.bgElevated }]}>
                      <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '600' }}>
                        {studio.room_count} rooms
                      </Text>
                    </View>
                  ) : null}
                  {studio.hourly_rate != null ? (
                    <View style={[styles.miniTag, { backgroundColor: colors.bgElevated }]}>
                      <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '600' }}>
                        {studio.currency ?? 'EUR'} {studio.hourly_rate}/h
                      </Text>
                    </View>
                  ) : null}
                </View>

                <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
                  Use studio →
                </Text>
              </View>
            </Pressable>
          ))
        )}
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
    paddingTop: 12,
    paddingBottom: 8,
    zIndex: 20,
  },
  scrollContent: { paddingHorizontal: spacing.lg, paddingTop: 4, paddingBottom: 48, gap: 14 },
  content: { padding: spacing.lg, paddingBottom: 48, gap: 14 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  h1: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  titleActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  suggestPill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  pillBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  heroCard: {
    borderRadius: 22,
    borderWidth: 1.25,
    padding: 18,
    gap: 10,
  },
  heroTitle: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  quickActionRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  quickBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radii.md,
    alignItems: 'center',
  },
  detailBlock: { gap: 3 },
  infoBanner: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  field: { gap: 6 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontSize: 13, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 10 },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
  },
  multilineInput: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 13,
    paddingVertical: 11,
    minHeight: 86,
    textAlignVertical: 'top',
    fontSize: 14,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  countRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  studioCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    gap: 8,
  },
  studioTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  ratingPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  studioBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
  },
  pillRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  miniTag: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.sm,
  },
  emeraldCta: {
    backgroundColor: primitives.emerald500,
    minHeight: 50,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: primitives.emerald500,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
  emeraldCtaText: { color: primitives.neutral950, fontSize: 15, fontWeight: '800' },
  gradientCta: {
    minHeight: 50,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: primitives.magenta500,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
  },
  gradientCtaText: { color: primitives.white, fontSize: 15, fontWeight: '800' },
});
