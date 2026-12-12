import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  UIManager,
  View,
} from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Camera, Check, Layers, Plus, Share2, X } from 'lucide-react-native';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { SwipeSongCard } from '@/components/SwipeSongCard';
import {
  createEquipmentItem,
  deleteEquipmentGroup,
  deleteEquipmentItem,
  fetchBandEquipmentInventory,
  fetchBandEquipmentValuation,
  fetchEquipmentGroups,
  fetchMyPersonalEquipment,
  fetchUpcomingBandEventsForPicker,
  revokeEquipmentBandAccess,
  saveEquipmentGroup,
  shareEquipmentWithBand,
  updateEquipmentItem,
  type EquipmentGroupWithItems,
} from '@/api/phase4';
import { formatWeight } from '@/lib/repertoire';
import {
  buildEquipmentGroupPdfHtml,
  buildSingleEquipmentPdfHtml,
  type ExportableEquipmentItem,
} from '@/lib/equipmentExport';
import { formatShortDate } from '@/lib/scheduling';
import { DUPLICATE_NAME_MESSAGE, hasDuplicateName } from '@/lib/validation';
import { queryKeys } from '@/lib/queryKeys';
import { gradients, primitives, radii, spacing } from '@/theme/tokens';
import type { BandEquipmentItem, EquipmentCategory, EquipmentCondition } from '@/types/database';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const CATEGORIES: ReadonlyArray<{ id: EquipmentCategory; label: string }> = [
  { id: 'instruments', label: 'Instruments' },
  { id: 'amplifiers', label: 'Amps' },
  { id: 'audio_equipment', label: 'Audio' },
  { id: 'effects', label: 'Effects' },
  { id: 'accessories', label: 'Accessories' },
  { id: 'lighting', label: 'Lighting' },
];

const FINISH_SWATCHES: ReadonlyArray<{ name: string; hex: string }> = [
  { name: '3-tone sunburst', hex: '#D97B29' },
  { name: 'Matte black', hex: '#2E2B3D' },
  { name: 'Olympic white', hex: '#F3F1F9' },
  { name: 'Fiesta red', hex: '#E04B5A' },
  { name: 'Ocean turquoise', hex: '#46BBCA' },
  { name: 'Butterscotch', hex: '#E8E138' },
  { name: 'Cosmic violet', hex: '#8A38F5' },
];

const CONDITIONS: ReadonlyArray<{ id: EquipmentCondition; label: string }> = [
  { id: 'excellent', label: 'Excellent' },
  { id: 'new', label: 'New' },
  { id: 'good', label: 'Good' },
  { id: 'fair', label: 'Fair' },
  { id: 'needs_repair', label: 'Needs repair' },
];

type ScreenMode = 'list' | 'add_step1' | 'add_step2' | 'detail' | 'group_form';

interface PrivateDetailsRow {
  serial_number?: string | null;
  estimated_value?: number | string | null;
  currency?: string | null;
}

/**
 * PostgREST returns 1:1 joined `equipment_private_details` as either an object or a 1-element array.
 */
function getPrivateDetails(item: { private_details?: unknown }): PrivateDetailsRow {
  const pd = item.private_details;
  if (!pd) return {};
  if (Array.isArray(pd)) return (pd[0] as PrivateDetailsRow) ?? {};
  return pd as PrivateDetailsRow;
}

/**
 * Parses numeric input cleanly across both US (1850.50) and European/Serbian (4,3) locales.
 */
function parseFlexibleNumber(raw: string): number | null {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) return null;
  const normalized = trimmed.includes(',') && !trimmed.includes('.')
    ? trimmed.replace(',', '.')
    : trimmed.replace(/,/g, '');
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

export default function EquipmentScreen() {
  const { colors } = useTheme();
  const { t, tr } = useI18n();
  const { user, bands, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = user?.id ?? null;
  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';

  const [mode, setMode] = useState<ScreenMode>('list');
  const [view, setView] = useState<'personal' | 'band' | 'groups'>('personal');
  const [categoryFilter, setCategoryFilter] = useState<'all' | EquipmentCategory>('all');
  const [selectedGearId, setSelectedGearId] = useState<string | null>(null);
  const [selectedBandGearItem, setSelectedBandGearItem] = useState<BandEquipmentItem | null>(null);
  const [editingGearId, setEditingGearId] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Equipment Group (Rig Combo) form state
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupNotes, setGroupNotes] = useState('');
  const [groupBandId, setGroupBandId] = useState<string | null>(activeBandId);
  const [groupEventId, setGroupEventId] = useState<string | null>(null);
  const [groupSelectedIds, setGroupSelectedIds] = useState<string[]>([]);
  const [groupCatFilter, setGroupCatFilter] = useState<'all' | EquipmentCategory>('all');

  // 2-step form state (Figma 07.1 & 07.2) — shared for Add and Edit
  const [ownershipTab, setOwnershipTab] = useState<'personal' | 'band'>('personal');
  const [photos, setPhotos] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<EquipmentCategory>('instruments');
  const [color, setColor] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [condition, setCondition] = useState<EquipmentCondition>('excellent');
  const [weightKg, setWeightKg] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [currency, setCurrency] = useState('EUR');
  const [notes, setNotes] = useState('');
  const [keepPrivate, setKeepPrivate] = useState(true);

  const pickPhotoFromCamera = async () => {
    if (photos.length >= 5) {
      Alert.alert('Photo limit reached', 'You can attach up to 5 photos per equipment item.');
      return;
    }
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera permission needed', 'Allow camera access in Settings to take gear photos.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.75,
    });
    if (!res.canceled && res.assets[0]?.uri) {
      setPhotos((prev) => [...prev, res.assets[0]!.uri].slice(0, 5));
    }
  };

  const pickPhotoFromLibrary = async () => {
    if (photos.length >= 5) {
      Alert.alert('Photo limit reached', 'You can attach up to 5 photos per equipment item.');
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Photo library permission needed', 'Allow photo access in Settings to select gear photos.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: 5 - photos.length,
      quality: 0.75,
    });
    if (!res.canceled && res.assets.length > 0) {
      const uris = res.assets.map((a) => a.uri).filter(Boolean);
      setPhotos((prev) => [...prev, ...uris].slice(0, 5));
    }
  };

  const removePhotoAt = (idx: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
  };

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

  const { data: equipmentGroups = [], isLoading: groupsLoading } = useQuery({
    queryKey: userId ? queryKeys.equipmentGroups(userId) : ['anon', 'equipment-groups'],
    queryFn: () => fetchEquipmentGroups(),
    enabled: Boolean(userId),
  });

  const { data: groupBandEvents = [] } = useQuery({
    queryKey:
      userId && groupBandId
        ? ['user', userId, 'band', groupBandId, 'events-picker']
        : ['anon', 'events-picker'],
    queryFn: () => fetchUpcomingBandEventsForPicker(groupBandId!),
    enabled: Boolean(userId && groupBandId && mode === 'group_form'),
  });

  const selectedPersonalItem = useMemo(
    () => personalGear.find((g) => g.id === selectedGearId) ?? null,
    [personalGear, selectedGearId]
  );

  // Dynamic category filter pills: ONLY show categories that actually exist in the current list
  const availableCategories = useMemo(() => {
    const present = new Set<EquipmentCategory>();
    if (view === 'personal') {
      for (const item of personalGear) present.add(item.category as EquipmentCategory);
    } else if (view === 'band') {
      for (const item of bandGear) present.add(item.category);
    }
    return CATEGORIES.filter((c) => present.has(c.id));
  }, [view, personalGear, bandGear]);

  const activeCategoryFilter =
    categoryFilter !== 'all' && availableCategories.some((c) => c.id === categoryFilter)
      ? categoryFilter
      : 'all';

  const filteredPersonalGear = useMemo(
    () =>
      activeCategoryFilter === 'all'
        ? personalGear
        : personalGear.filter((i) => i.category === activeCategoryFilter),
    [personalGear, activeCategoryFilter]
  );

  const filteredBandGear = useMemo(
    () =>
      activeCategoryFilter === 'all'
        ? bandGear
        : bandGear.filter((i) => i.category === activeCategoryFilter),
    [bandGear, activeCategoryFilter]
  );

  // Unified selectable gear pool for Gear Groups (user's personal gear + band-owned gear from active band)
  const groupSelectableGear = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        category: EquipmentCategory;
        weight_kg: number | null;
        quantity: number;
        estimated_value: number | null;
        currency: string;
        sourceLabel: string;
      }
    >();
    for (const item of personalGear) {
      const priv = getPrivateDetails(item);
      map.set(item.id, {
        id: item.id,
        name: item.name,
        category: item.category as EquipmentCategory,
        weight_kg: item.weight_kg,
        quantity: item.quantity ?? 1,
        estimated_value: priv.estimated_value != null ? Number(priv.estimated_value) : null,
        currency: priv.currency ?? 'EUR',
        sourceLabel: 'Personal',
      });
    }
    for (const item of bandGear) {
      if (!map.has(item.equipment_id)) {
        map.set(item.equipment_id, {
          id: item.equipment_id,
          name: item.name,
          category: item.category,
          weight_kg: item.weight_kg,
          quantity: item.quantity ?? 1,
          estimated_value: item.estimated_value != null ? Number(item.estimated_value) : null,
          currency: item.currency ?? 'EUR',
          sourceLabel: item.owner_display_name,
        });
      }
    }
    return Array.from(map.values());
  }, [personalGear, bandGear]);

  const groupAvailableCategories = useMemo(() => {
    const present = new Set<EquipmentCategory>();
    for (const item of groupSelectableGear) present.add(item.category);
    return CATEGORIES.filter((c) => present.has(c.id));
  }, [groupSelectableGear]);

  const activeGroupCatFilter =
    groupCatFilter !== 'all' && groupAvailableCategories.some((c) => c.id === groupCatFilter)
      ? groupCatFilter
      : 'all';

  const filteredGroupPool = useMemo(
    () =>
      activeGroupCatFilter === 'all'
        ? groupSelectableGear
        : groupSelectableGear.filter((i) => i.category === activeGroupCatFilter),
    [groupSelectableGear, activeGroupCatFilter]
  );

  const openNewGroupForm = () => {
    setEditingGroupId(null);
    setGroupName('');
    setGroupNotes('');
    setGroupBandId(activeBandId);
    setGroupEventId(null);
    setGroupSelectedIds([]);
    setGroupCatFilter('all');
    setMode('group_form');
  };

  const openEditGroupForm = (grp: EquipmentGroupWithItems) => {
    setEditingGroupId(grp.id);
    setGroupName(grp.name);
    setGroupNotes(grp.notes ?? '');
    setGroupBandId(grp.band_id ?? null);
    setGroupEventId(grp.event_id ?? null);
    setGroupSelectedIds(grp.items.map((i) => i.equipment_id));
    setGroupCatFilter('all');
    setMode('group_form');
  };

  const toggleGroupItem = (equipmentId: string) => {
    setGroupSelectedIds((prev) =>
      prev.includes(equipmentId) ? prev.filter((id) => id !== equipmentId) : [...prev, equipmentId]
    );
  };

  const saveGroupMutation = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error('Sign in required');
      if (!groupName.trim()) throw new Error('Enter a name for this gear group');
      if (hasDuplicateName(groupName, equipmentGroups, editingGroupId)) {
        throw new Error(DUPLICATE_NAME_MESSAGE);
      }
      if (groupSelectedIds.length === 0) throw new Error('Select at least one gear item');
      await saveEquipmentGroup({
        groupId: editingGroupId,
        ownerUserId: userId,
        name: groupName,
        bandId: groupBandId,
        eventId: groupBandId ? groupEventId : null,
        notes: groupNotes,
        equipmentIds: groupSelectedIds,
      });
    },
    onSuccess: () => {
      if (userId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.equipmentGroups(userId) });
      }
      setMode('list');
      setView('groups');
    },
    onError: (err: Error) => Alert.alert('Could not save gear group', err.message),
  });

  const deleteGroupMutation = useMutation({
    mutationFn: (groupId: string) => deleteEquipmentGroup(groupId),
    onSuccess: () => {
      if (userId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.equipmentGroups(userId) });
      }
    },
    onError: (err: Error) => Alert.alert('Could not delete gear group', err.message),
  });

  const confirmDeleteGroup = (grp: EquipmentGroupWithItems) => {
    Alert.alert('Delete gear group', `Remove "${grp.name}"? Your individual gear items will stay safe.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => deleteGroupMutation.mutate(grp.id),
      },
    ]);
  };

  // Summary metrics for 2-column Bento cards (Figma 05.3) — reads `private_details` properly!
  const summaryStats = useMemo(() => {
    if (view === 'personal') {
      let totalVal = 0;
      let missingVal = 0;
      let totalWeight = 0;
      let foundCurrency = 'EUR';
      for (const item of personalGear) {
        const priv = getPrivateDetails(item);
        const val = priv.estimated_value != null ? Number(priv.estimated_value) : null;
        if (val !== null && Number.isFinite(val)) {
          totalVal += val;
          if (priv.currency) foundCurrency = priv.currency;
        } else {
          missingVal++;
        }
        if (item.weight_kg != null) totalWeight += Number(item.weight_kg) * (item.quantity || 1);
      }
      return {
        currency: foundCurrency,
        totalVal,
        missingVal,
        totalWeight,
      };
    }
    const totalWeight = Number(valuation[0]?.total_weight_kg ?? 0);
    const valRow = valuation.find((v) => v.currency);
    return {
      currency: valRow?.currency ?? 'EUR',
      totalVal: Number(valRow?.total_estimated_value ?? 0),
      missingVal: Number(valRow?.missing_value_count ?? 0),
      totalWeight,
    };
  }, [view, personalGear, valuation]);

  const invalidateGear = () => {
    if (userId) {
      queryClient.invalidateQueries({ queryKey: queryKeys.personalEquipment(userId) });
      if (activeBandId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bandEquipment(userId, activeBandId) });
      }
    }
  };

  const resetForm = () => {
    setEditingGearId(null);
    setPhotos([]);
    setName('');
    setCategory('instruments');
    setColor('');
    setQuantity('1');
    setCondition('excellent');
    setWeightKg('');
    setSerialNumber('');
    setEstimatedValue('');
    setCurrency('EUR');
    setNotes('');
    setKeepPrivate(true);
  };

  const openAddForm = () => {
    resetForm();
    setOwnershipTab(view === 'band' ? 'band' : 'personal');
    setMode('add_step1');
  };

  const openEditPersonal = (item: (typeof personalGear)[number]) => {
    const priv = getPrivateDetails(item);
    setEditingGearId(item.id);
    setOwnershipTab('personal');
    setPhotos(item.photo_path ? [item.photo_path] : []);
    setName(item.name);
    setCategory(item.category as EquipmentCategory);
    setColor(item.color ?? '');
    setQuantity(String(item.quantity ?? 1));
    setCondition((item.condition as EquipmentCondition) ?? 'excellent');
    setWeightKg(item.weight_kg != null ? String(item.weight_kg) : '');
    setSerialNumber(priv.serial_number ?? '');
    setEstimatedValue(priv.estimated_value != null ? String(priv.estimated_value) : '');
    setCurrency(priv.currency ?? 'EUR');
    setNotes(item.notes ?? '');
    setMode('add_step1');
  };

  const openEditBandItem = (item: BandEquipmentItem) => {
    setEditingGearId(item.equipment_id);
    setOwnershipTab(item.ownership_type);
    setPhotos(item.photo_path ? [item.photo_path] : []);
    setName(item.name);
    setCategory(item.category);
    setColor(item.color ?? '');
    setQuantity(String(item.quantity ?? 1));
    setCondition(item.condition ?? 'excellent');
    setWeightKg(item.weight_kg != null ? String(item.weight_kg) : '');
    setSerialNumber(item.serial_number ?? '');
    setEstimatedValue(item.estimated_value != null ? String(item.estimated_value) : '');
    setCurrency(item.currency ?? 'EUR');
    setNotes(item.notes ?? '');
    setMode('add_step1');
  };

  const handleExportPdfHtml = async (html: string, title: string) => {
    setExportingPdf(true);
    try {
      const { uri } = await Print.printToFileAsync({ html });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: `Export ${title}`,
          UTI: 'com.adobe.pdf',
        });
      } else {
        Alert.alert('PDF created', `Saved to ${uri}`);
      }
    } catch (err) {
      Alert.alert('Export failed', err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportSingleEquipment = (item: ExportableEquipmentItem) => {
    const html = buildSingleEquipmentPdfHtml(item);
    void handleExportPdfHtml(html, item.name);
  };

  const handleExportGroup = (grp: EquipmentGroupWithItems) => {
    const items: ExportableEquipmentItem[] = grp.items
      .map((entry) => entry.equipment)
      .filter((eq): eq is NonNullable<typeof eq> => Boolean(eq))
      .map((eq) => {
        const pd = getPrivateDetails(eq);
        return {
          name: eq.name,
          category: eq.category,
          color: eq.color,
          quantity: eq.quantity,
          condition: eq.condition,
          weightKg: eq.weight_kg,
          serialNumber: pd.serial_number ?? null,
          estimatedValue: pd.estimated_value != null ? Number(pd.estimated_value) : null,
          currency: pd.currency ?? 'EUR',
          notes: eq.notes,
        };
      });
    const html = buildEquipmentGroupPdfHtml(
      {
        name: grp.name,
        bandName: grp.band?.name ?? null,
        eventTitle: grp.event?.title ?? null,
        notes: grp.notes,
      },
      items
    );
    void handleExportPdfHtml(html, grp.name);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error('Sign in required');
      if (!name.trim()) throw new Error('Equipment name is required');
      const duplicatePool =
        ownershipTab === 'band'
          ? bandGear.map((g) => ({ id: g.equipment_id, name: g.name }))
          : personalGear.map((g) => ({ id: g.id, name: g.name }));
      if (hasDuplicateName(name, duplicatePool, editingGearId)) {
        throw new Error(DUPLICATE_NAME_MESSAGE);
      }
      const parsedWeight = parseFlexibleNumber(weightKg);
      const parsedVal = parseFlexibleNumber(estimatedValue);
      const parsedQty = serialNumber.trim() ? 1 : Math.max(1, parseInt(quantity, 10) || 1);

      if (editingGearId) {
        await updateEquipmentItem(editingGearId, {
          name,
          category,
          quantity: parsedQty,
          color,
          condition,
          photoPath: photos[0] ?? null,
          weightKg: parsedWeight,
          serialNumber,
          estimatedValue: parsedVal,
          currency,
          notes,
        });
        return;
      }

      if (ownershipTab === 'band' && !activeBandId) {
        throw new Error('Select a band first to add band-owned gear');
      }

      await createEquipmentItem({
        ownershipType: ownershipTab === 'band' && activeBandId ? 'band' : 'personal',
        ownerUserId: ownershipTab === 'personal' ? userId : null,
        ownerBandId: ownershipTab === 'band' ? activeBandId : null,
        createdBy: userId,
        name,
        category,
        quantity: parsedQty,
        color,
        condition,
        photoPath: photos[0] ?? null,
        weightKg: parsedWeight,
        serialNumber,
        estimatedValue: parsedVal,
        currency,
        notes,
        shareBandIds: ownershipTab === 'personal' && activeBandId ? [activeBandId] : [],
      });
    },
    onSuccess: () => {
      resetForm();
      setMode('list');
      invalidateGear();
    },
    onError: (err: Error) => Alert.alert('Could not save gear', err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (equipmentId: string) => deleteEquipmentItem(equipmentId),
    onMutate: () => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    },
    onSuccess: () => {
      if (selectedGearId) setSelectedGearId(null);
      setMode('list');
      invalidateGear();
    },
    onError: (err: Error) => Alert.alert('Could not delete gear', err.message),
  });

  const confirmDeleteGear = (equipmentId: string, gearName: string) => {
    Alert.alert('Delete equipment', `Permanently delete "${gearName}" from your inventory?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => deleteMutation.mutate(equipmentId),
      },
    ]);
  };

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

  // =========================================================================
  // 07.1 ADD / EDIT EQUIPMENT STEP 1 — Basics & Color
  // =========================================================================
  if (mode === 'add_step1') {
    const isEditing = Boolean(editingGearId);
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        <KeyboardAwareScrollView contentContainerStyle={styles.content}>
          <View style={styles.topBar}>
            <Pressable
              hitSlop={12}
              onPress={() => {
                resetForm();
                setMode('list');
              }}
            >
              <Text style={{ color: colors.textMuted, fontSize: 14, fontWeight: '600' }}>
                Cancel
              </Text>
            </Pressable>
            <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
              {isEditing ? 'Edit equipment' : 'Add equipment'}
            </Text>
            <View style={[styles.stepPill, { backgroundColor: primitives.cyan900 }]}>
              <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                1 / 2
              </Text>
            </View>
          </View>

          {/* Personal / Band toggle (only when creating new gear) */}
          {!isEditing ? (
            <View
              style={[
                styles.segmentBar,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
              ]}
            >
              {(['personal', 'band'] as const).map((t) => {
                const active = ownershipTab === t;
                return (
                  <Pressable
                    key={t}
                    onPress={() => setOwnershipTab(t)}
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
                      {t === 'personal' ? 'Personal gear' : 'Band gear'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {/* Photos (X / 5 max) Card — exact match to Figma 07.1 */}
          <View
            style={[
              styles.photosCard,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <View style={styles.photosHeader}>
              <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                Photos ({photos.length} / 5 max)
              </Text>
              <View style={styles.photoActionPills}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={pickPhotoFromCamera}
                  style={[styles.photoActionPill, { backgroundColor: primitives.cyan900 }]}
                >
                  <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                    Take photo
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={pickPhotoFromLibrary}
                  style={[styles.photoActionPill, { backgroundColor: primitives.violet900 }]}
                >
                  <Text style={{ color: primitives.violet300, fontSize: 11, fontWeight: '700' }}>
                    Library
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.photoSlotsRow}>
              {[0, 1, 2, 3, 4].map((slotIdx) => {
                const uri = photos[slotIdx];
                if (uri) {
                  return (
                    <TouchableOpacity
                      key={`photo-${slotIdx}`}
                      activeOpacity={0.85}
                      onPress={() => removePhotoAt(slotIdx)}
                      style={styles.photoThumbSlot}
                    >
                      <Image source={{ uri }} style={styles.photoThumbImg} />
                      <View style={styles.photoRemoveBadge}>
                        <X size={10} color={primitives.white} />
                      </View>
                      {slotIdx === 0 ? (
                        <View style={styles.coverTag}>
                          <Text style={styles.coverTagText}>Cover</Text>
                        </View>
                      ) : null}
                    </TouchableOpacity>
                  );
                }

                const isCameraSlot = slotIdx === photos.length;
                return (
                  <TouchableOpacity
                    key={`slot-${slotIdx}`}
                    activeOpacity={0.8}
                    onPress={isCameraSlot ? pickPhotoFromCamera : pickPhotoFromLibrary}
                    style={[
                      styles.emptyPhotoSlot,
                      isCameraSlot
                        ? {
                            borderColor: primitives.cyan500,
                            borderStyle: 'dashed',
                            backgroundColor: 'rgba(23, 59, 70, 0.35)',
                          }
                        : {
                            borderColor: colors.borderSubtle,
                            backgroundColor: colors.bgElevated,
                          },
                    ]}
                  >
                    {isCameraSlot ? (
                      <>
                        <Camera size={16} color={primitives.cyan300} />
                        <Text style={{ color: primitives.cyan300, fontSize: 10, fontWeight: '700' }}>
                          Cam
                        </Text>
                      </>
                    ) : (
                      <Plus size={16} color={colors.textMuted} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Category* chips (Cyan active pill matching Figma 07.1) */}
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Category*</Text>
            <View style={styles.chipRow}>
              {CATEGORIES.map((c) => {
                const active = category === c.id;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => setCategory(c.id)}
                    style={[
                      styles.catChip,
                      {
                        backgroundColor: active ? primitives.cyan400 : colors.bgSurface,
                        borderColor: active ? primitives.cyan400 : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? primitives.neutral950 : colors.textSecondary,
                        fontSize: 12,
                        fontWeight: '700',
                      }}
                    >
                      {c.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* 1. Name* */}
          <View style={styles.field}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>1. Name*</Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>Required</Text>
            </View>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Fender Jazz Bass 1978"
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

          {/* 5. Color / finish + interactive swatches (Figma 07.1) */}
          <View style={styles.field}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>5. Color / finish</Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>Stage ID</Text>
            </View>
            <TextInput
              value={color}
              onChangeText={setColor}
              placeholder="3-tone sunburst"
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
            <View style={styles.swatchRow}>
              {FINISH_SWATCHES.map((sw) => {
                const active = color.toLowerCase() === sw.name.toLowerCase();
                return (
                  <Pressable
                    key={sw.name}
                    onPress={() => setColor(sw.name)}
                    style={[
                      styles.swatch,
                      {
                        backgroundColor: sw.hex,
                        borderColor: active ? primitives.white : 'rgba(255,255,255,0.2)',
                        borderWidth: active ? 2.5 : 1,
                      },
                    ]}
                  />
                );
              })}
              <Text style={{ color: colors.textMuted, fontSize: 11, marginLeft: 4 }}>Finish</Text>
            </View>
          </View>

          {/* Quantity* & Condition (2-column matching Figma 07.1) */}
          <View style={styles.row}>
            <View style={[styles.field, { flex: 0.9 }]}>
              <View style={styles.labelRow}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>Quantity*</Text>
                <Text style={{ color: colors.textMuted, fontSize: 10 }}>Serial = 1</Text>
              </View>
              <TextInput
                value={quantity}
                onChangeText={setQuantity}
                keyboardType="number-pad"
                placeholder="1"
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

            <View style={[styles.field, { flex: 1.2 }]}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>Condition</Text>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  const idx = CONDITIONS.findIndex((c) => c.id === condition);
                  const next = CONDITIONS[(idx + 1) % CONDITIONS.length]!;
                  setCondition(next.id);
                }}
                style={[
                  styles.input,
                  styles.conditionPicker,
                  { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
                ]}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '600' }}>
                  {CONDITIONS.find((c) => c.id === condition)?.label ?? 'Excellent'}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>▾</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Glowing Magenta→Violet CTA (Figma 07.1) */}
          <Pressable
            onPress={() => {
              if (!name.trim()) {
                Alert.alert('Equipment name required', 'Enter a name before continuing.');
                return;
              }
              const duplicatePool =
                ownershipTab === 'band'
                  ? bandGear.map((g) => ({ id: g.equipment_id, name: g.name }))
                  : personalGear.map((g) => ({ id: g.id, name: g.name }));
              if (hasDuplicateName(name, duplicatePool, editingGearId)) {
                Alert.alert('Duplicate name', DUPLICATE_NAME_MESSAGE);
                return;
              }
              setMode('add_step2');
            }}
            style={{ marginTop: 8 }}
          >
            <LinearGradient
              colors={[...gradients.stageNeon]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.gradientCta}
            >
              <Text style={styles.gradientCtaText}>Next: value, weight & notes</Text>
            </LinearGradient>
          </Pressable>
        </KeyboardAwareScrollView>
      </SafeAreaView>
    );
  }

  // =========================================================================
  // 07.2 ADD / EDIT EQUIPMENT STEP 2 — Value, Weight, Serial & Note
  // =========================================================================
  if (mode === 'add_step2') {
    const isEditing = Boolean(editingGearId);
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        <KeyboardAwareScrollView contentContainerStyle={styles.content}>
          <View style={styles.topBar}>
            <Pressable hitSlop={12} onPress={() => setMode('add_step1')}>
              <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
                ← Back
              </Text>
            </Pressable>
            <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
              Specs and notes
            </Text>
            <View style={[styles.stepPill, { backgroundColor: primitives.magenta900 }]}>
              <Text style={{ color: primitives.magenta300, fontSize: 11, fontWeight: '700' }}>
                2 / 2
              </Text>
            </View>
          </View>

          {/* Summary Banner (Figma 07.2) */}
          <View
            style={[
              styles.summaryBar,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text
              style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600', flex: 1 }}
              numberOfLines={1}
            >
              {name}
              {color ? ` • ${color}` : ''}
            </Text>
            <View style={[styles.stepPill, { backgroundColor: primitives.cyan900 }]}>
              <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                Qty {serialNumber.trim() ? '1' : quantity || '1'}
              </Text>
            </View>
          </View>

          {/* 2. Value + 3. Weight (2-column matching Figma 07.2) */}
          <View style={styles.row}>
            <View style={[styles.field, { flex: 1.2 }]}>
              <View style={styles.labelRow}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>2. Value</Text>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>Private</Text>
              </View>
              <View
                style={[
                  styles.inlineInputBox,
                  { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
                ]}
              >
                <TextInput
                  value={estimatedValue}
                  onChangeText={setEstimatedValue}
                  keyboardType="decimal-pad"
                  placeholder="1850"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.inlineTextInput, { color: colors.textPrimary }]}
                />
                <TextInput
                  value={currency}
                  onChangeText={setCurrency}
                  maxLength={3}
                  autoCapitalize="characters"
                  style={[
                    styles.unitPill,
                    { backgroundColor: primitives.cyan900, color: primitives.cyan300 },
                  ]}
                />
              </View>
            </View>

            <View style={[styles.field, { flex: 0.9 }]}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>3. Weight</Text>
              <View
                style={[
                  styles.inlineInputBox,
                  { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
                ]}
              >
                <TextInput
                  value={weightKg}
                  onChangeText={setWeightKg}
                  keyboardType="decimal-pad"
                  placeholder="4.3"
                  placeholderTextColor={colors.textMuted}
                  style={[styles.inlineTextInput, { color: colors.textPrimary }]}
                />
                <View style={[styles.unitBadge, { backgroundColor: primitives.yellow900 }]}>
                  <Text style={{ color: primitives.yellow300, fontSize: 11, fontWeight: '700' }}>
                    kg
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* 4. Serial number (Private magenta pill) */}
          <View style={styles.field}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>4. Serial number</Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>Locks qty to 1</Text>
            </View>
            <View
              style={[
                styles.inlineInputBox,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
              ]}
            >
              <TextInput
                value={serialNumber}
                onChangeText={setSerialNumber}
                placeholder="S847291"
                placeholderTextColor={colors.textMuted}
                style={[styles.inlineTextInput, { color: colors.textPrimary }]}
              />
              <View style={[styles.unitBadge, { backgroundColor: primitives.magenta900 }]}>
                <Text style={{ color: primitives.magenta300, fontSize: 11, fontWeight: '700' }}>
                  Private
                </Text>
              </View>
            </View>
          </View>

          {/* 6. Note (identifying marks) */}
          <View style={styles.field}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>
                6. Note (identifying marks)
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>Scratches, stickers</Text>
            </View>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Scratches, case stickers, custom pickups, or identifying marks..."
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

          {/* Privacy Toggle Card (Figma 07.2) */}
          <View
            style={[
              styles.privacyCard,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                Keep value & serial private
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                Hidden from shared bands by default
              </Text>
            </View>
            <Switch
              value={keepPrivate}
              onValueChange={setKeepPrivate}
              trackColor={{ false: colors.bgInteractive, true: primitives.emerald500 }}
              thumbColor={primitives.white}
            />
          </View>

          {/* Glowing Emerald CTA (Figma 07.2: Save equipment) */}
          <Pressable
            onPress={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            style={[styles.emeraldCta, saveMutation.isPending && { opacity: 0.7 }]}
          >
            <Text style={styles.emeraldCtaText}>
              {saveMutation.isPending
                ? 'Saving...'
                : isEditing
                ? 'Save changes'
                : 'Save equipment'}
            </Text>
          </Pressable>
        </KeyboardAwareScrollView>
      </SafeAreaView>
    );
  }

  // =========================================================================
  // GEAR GROUP (RIG COMBO) BUILDER SCREEN
  // =========================================================================
  if (mode === 'group_form') {
    const selectedPoolItems = groupSelectableGear.filter((g) => groupSelectedIds.includes(g.id));
    const comboWeight = selectedPoolItems.reduce(
      (sum, g) => sum + (g.weight_kg != null ? Number(g.weight_kg) * g.quantity : 0),
      0
    );
    const comboVal = selectedPoolItems.reduce(
      (sum, g) => sum + (g.estimated_value != null ? Number(g.estimated_value) : 0),
      0
    );

    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        <View style={styles.fixedHeader}>
          <TouchableOpacity
            activeOpacity={0.75}
            hitSlop={{ top: 10, bottom: 12, left: 12, right: 16 }}
            onPress={() => setMode('list')}
          >
            <Text style={{ color: colors.textMuted, fontSize: 15, fontWeight: '600' }}>
              ← Cancel
            </Text>
          </TouchableOpacity>
          <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
            {editingGroupId ? 'Edit gear group' : 'New gear group'}
          </Text>
          <View style={{ width: 64 }} />
        </View>

        <KeyboardAwareScrollView contentContainerStyle={styles.scrollContent}>
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Group name*</Text>
            <TextInput
              value={groupName}
              onChangeText={setGroupName}
              placeholder="Add group name"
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

          {/* Assign to Band */}
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Assign to band</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterPillRow}
            >
              <Pressable
                onPress={() => {
                  setGroupBandId(null);
                  setGroupEventId(null);
                }}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: groupBandId === null ? primitives.cyan900 : colors.bgSurface,
                    borderColor: groupBandId === null ? primitives.cyan500 : colors.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={{
                    color: groupBandId === null ? primitives.cyan300 : colors.textSecondary,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  Personal only
                </Text>
              </Pressable>
              {bands.map((b) => {
                const active = groupBandId === b.band_id;
                return (
                  <Pressable
                    key={b.band_id}
                    onPress={() => {
                      setGroupBandId(b.band_id);
                      if (groupBandId !== b.band_id) setGroupEventId(null);
                    }}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active ? primitives.magenta900 : colors.bgSurface,
                        borderColor: active ? primitives.magenta500 : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? primitives.magenta300 : colors.textSecondary,
                        fontSize: 12,
                        fontWeight: '700',
                      }}
                    >
                      {b.band.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Assign to Event (when a band is selected) */}
          {groupBandId ? (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>
                Assign to event (optional)
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterPillRow}
              >
                <Pressable
                  onPress={() => setGroupEventId(null)}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: groupEventId === null ? primitives.violet900 : colors.bgSurface,
                      borderColor:
                        groupEventId === null ? primitives.violet400 : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: groupEventId === null ? primitives.violet300 : colors.textSecondary,
                      fontSize: 12,
                      fontWeight: '700',
                    }}
                  >
                    {tr('All', 'Sve')} gigs (reusable)
                  </Text>
                </Pressable>
                {groupBandEvents.map((ev) => {
                  const active = groupEventId === ev.id;
                  return (
                    <Pressable
                      key={ev.id}
                      onPress={() => setGroupEventId(ev.id)}
                      style={[
                        styles.filterPill,
                        {
                          backgroundColor: active ? primitives.yellow900 : colors.bgSurface,
                          borderColor: active ? primitives.yellow500 : colors.borderSubtle,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? primitives.yellow300 : colors.textSecondary,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {ev.title} ({formatShortDate(ev.start_at)})
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* Notes */}
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Rig notes (optional)</Text>
            <TextInput
              value={groupNotes}
              onChangeText={setGroupNotes}
              placeholder="Add notes"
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

          {/* Live Rig Summary Banner */}
          <View
            style={[
              styles.comboSummaryBar,
              { backgroundColor: colors.bgSurface, borderColor: 'rgba(70, 187, 202, 0.5)' },
            ]}
          >
            <Text style={{ color: primitives.cyan300, fontSize: 13, fontWeight: '800' }}>
              {selectedPoolItems.length} item{selectedPoolItems.length === 1 ? '' : 's'} selected
            </Text>
            <Text style={{ color: primitives.yellow300, fontSize: 13, fontWeight: '700' }}>
              {comboWeight.toFixed(1)} kg • EUR {comboVal.toLocaleString()}
            </Text>
          </View>

          {/* Dynamic Category Filter Pills (only shows categories present in user's gear) */}
          {groupAvailableCategories.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterPillRow}
            >
              <Pressable
                onPress={() => setGroupCatFilter('all')}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor:
                      activeGroupCatFilter === 'all' ? primitives.cyan400 : colors.bgSurface,
                    borderColor:
                      activeGroupCatFilter === 'all' ? primitives.cyan400 : colors.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={{
                    color:
                      activeGroupCatFilter === 'all' ? primitives.neutral950 : colors.textSecondary,
                    fontSize: 12,
                    fontWeight: '700',
                  }}
                >
                  {tr('All', 'Sve')} ({groupSelectableGear.length})
                </Text>
              </Pressable>
              {groupAvailableCategories.map((c) => {
                const active = activeGroupCatFilter === c.id;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => setGroupCatFilter(c.id)}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active ? primitives.cyan400 : colors.bgSurface,
                        borderColor: active ? primitives.cyan400 : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? primitives.neutral950 : colors.textSecondary,
                        fontSize: 12,
                        fontWeight: '700',
                      }}
                    >
                      {c.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {/* Multi-select Gear Checklist */}
          {filteredGroupPool.length === 0 ? (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
              ]}
            >
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                Add some equipment first to build a gear group.
              </Text>
            </View>
          ) : (
            filteredGroupPool.map((item) => {
              const checked = groupSelectedIds.includes(item.id);
              return (
                <Pressable
                  key={item.id}
                  onPress={() => toggleGroupItem(item.id)}
                  style={[
                    styles.groupSelectRow,
                    {
                      backgroundColor: checked ? 'rgba(23, 59, 70, 0.55)' : colors.bgSurface,
                      borderColor: checked ? primitives.cyan400 : colors.borderSubtle,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.checkboxBox,
                      {
                        backgroundColor: checked ? primitives.cyan400 : colors.bgElevated,
                        borderColor: checked ? primitives.cyan400 : colors.borderDefault,
                      },
                    ]}
                  >
                    {checked ? <Check size={14} color={primitives.neutral950} strokeWidth={3} /> : null}
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                      {item.name}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                      {CATEGORIES.find((c) => c.id === item.category)?.label ?? item.category}
                      {item.weight_kg != null ? ` • ${item.weight_kg} kg` : ''}
                      {item.estimated_value != null
                        ? ` • ${item.currency} ${item.estimated_value.toLocaleString()}`
                        : ''}
                    </Text>
                  </View>
                </Pressable>
              );
            })
          )}

          <Pressable
            onPress={() => saveGroupMutation.mutate()}
            disabled={saveGroupMutation.isPending}
            style={[styles.emeraldCta, { opacity: saveGroupMutation.isPending ? 0.6 : 1 }]}
          >
            <Text style={styles.emeraldCtaText}>
              {saveGroupMutation.isPending
                ? 'Saving group...'
                : editingGroupId
                ? 'Save group changes'
                : 'Save gear group'}
            </Text>
          </Pressable>
        </KeyboardAwareScrollView>
      </SafeAreaView>
    );
  }

  // =========================================================================
  // 07.3 EQUIPMENT DETAIL & SHARING + ATA CARNET ADMIN VIEW
  // =========================================================================
  if (mode === 'detail' && (selectedPersonalItem || selectedBandGearItem)) {
    const isPersonalOwner = Boolean(selectedPersonalItem);
    const detailName = selectedPersonalItem
      ? selectedPersonalItem.name
      : selectedBandGearItem?.name ?? '';
    const detailCategory = selectedPersonalItem
      ? selectedPersonalItem.category
      : selectedBandGearItem?.category ?? 'instruments';
    const detailColor = selectedPersonalItem
      ? selectedPersonalItem.color
      : selectedBandGearItem?.color ?? null;
    const detailWeight = selectedPersonalItem
      ? selectedPersonalItem.weight_kg
      : selectedBandGearItem?.weight_kg ?? null;
    const detailNotes = selectedPersonalItem
      ? selectedPersonalItem.notes
      : selectedBandGearItem?.notes ?? null;
    const detailPhoto = selectedPersonalItem
      ? selectedPersonalItem.photo_path
      : selectedBandGearItem?.photo_path ?? null;
    const priv = selectedPersonalItem
      ? getPrivateDetails(selectedPersonalItem)
      : {
          estimated_value: selectedBandGearItem?.estimated_value ?? null,
          currency: selectedBandGearItem?.currency ?? null,
          serial_number: selectedBandGearItem?.serial_number ?? null,
        };
    const canEditThisDetail =
      isPersonalOwner ||
      (selectedBandGearItem?.ownership_type === 'band' && isAdmin);
    const isAdminCarnetView =
      !isPersonalOwner && isAdmin && selectedBandGearItem?.ownership_type === 'personal';

    const accesses = (selectedPersonalItem?.band_access ?? []) as Array<{
      id: string;
      band_id: string;
      revoked_at: string | null;
    }>;
    const activeAccesses = accesses.filter((a) => !a.revoked_at);

    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        <View style={styles.fixedHeader}>
          <TouchableOpacity
            activeOpacity={0.75}
            hitSlop={{ top: 10, bottom: 12, left: 12, right: 16 }}
            onPress={() => {
              setSelectedGearId(null);
              setSelectedBandGearItem(null);
              setMode('list');
            }}
          >
            <Text style={{ color: colors.brandSecondary, fontSize: 15, fontWeight: '700' }}>
              ← Back
            </Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.scrollContent}>

          {/* Cyan-bordered Detail Hero Card (Figma 07.3) */}
          <View
            style={[
              styles.detailCard,
              {
                backgroundColor: colors.bgSurface,
                borderColor: 'rgba(70, 187, 202, 0.7)',
              },
            ]}
          >
            <View style={styles.pillRow}>
              <View style={[styles.tagPill, { backgroundColor: primitives.magenta900 }]}>
                <Text style={{ color: primitives.magenta300, fontSize: 11, fontWeight: '700' }}>
                  {isPersonalOwner
                    ? 'Personal gear'
                    : selectedBandGearItem?.ownership_type === 'band'
                    ? 'Band gear'
                    : selectedBandGearItem?.owner_display_name ?? 'Member gear'}
                </Text>
              </View>
              <View style={[styles.tagPill, { backgroundColor: primitives.cyan900 }]}>
                <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                  {CATEGORIES.find((c) => c.id === detailCategory)?.label ??
                    detailCategory.replace('_', ' ')}
                </Text>
              </View>
              {isAdminCarnetView ? (
                <View style={[styles.tagPill, { backgroundColor: primitives.yellow900 }]}>
                  <Text style={{ color: primitives.yellow300, fontSize: 11, fontWeight: '700' }}>
                    ATA Carnet • Admin view
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.titleActionRow}>
              <Text style={[styles.detailTitle, { color: colors.textPrimary, flex: 1 }]}>
                {detailName}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  disabled={exportingPdf}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={() =>
                    handleExportSingleEquipment({
                      name: detailName,
                      category: detailCategory,
                      ownershipLabel: isPersonalOwner
                        ? 'Personal gear'
                        : selectedBandGearItem?.ownership_type === 'band'
                        ? 'Band gear'
                        : selectedBandGearItem?.owner_display_name ?? 'Member gear',
                      color: detailColor,
                      quantity: selectedPersonalItem
                        ? selectedPersonalItem.quantity
                        : selectedBandGearItem?.quantity ?? 1,
                      condition: selectedPersonalItem
                        ? selectedPersonalItem.condition
                        : selectedBandGearItem?.condition ?? null,
                      weightKg: detailWeight,
                      serialNumber: priv.serial_number ?? null,
                      estimatedValue:
                        priv.estimated_value != null ? Number(priv.estimated_value) : null,
                      currency: priv.currency ?? 'EUR',
                      notes: detailNotes,
                    })
                  }
                  style={[
                    styles.editPill,
                    {
                      backgroundColor: 'rgba(23, 59, 70, 0.85)',
                      borderColor: primitives.cyan500,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 5,
                      opacity: exportingPdf ? 0.6 : 1,
                    },
                  ]}
                >
                  <Share2 size={13} color={primitives.cyan300} />
                  <Text style={{ color: primitives.cyan300, fontSize: 12, fontWeight: '700' }}>
                    {exportingPdf ? '...' : 'Export'}
                  </Text>
                </TouchableOpacity>
                {canEditThisDetail ? (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
                    onPress={() => {
                      if (selectedPersonalItem) openEditPersonal(selectedPersonalItem);
                      else if (selectedBandGearItem) openEditBandItem(selectedBandGearItem);
                    }}
                    style={[
                      styles.editPill,
                      { backgroundColor: colors.bgElevated, borderColor: primitives.cyan500 },
                    ]}
                  >
                    <Text style={{ color: primitives.cyan300, fontSize: 13, fontWeight: '700' }}>
                      Edit
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            {/* Photo preview strip matching Figma 07.3 */}
            <View style={styles.detailPhotoRow}>
              {detailPhoto ? (
                <View style={styles.detailPhotoThumb}>
                  <Image
                    source={{ uri: detailPhoto }}
                    style={styles.photoThumbImg}
                  />
                </View>
              ) : null}
              {canEditThisDetail ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => {
                    if (selectedPersonalItem) openEditPersonal(selectedPersonalItem);
                    else if (selectedBandGearItem) openEditBandItem(selectedBandGearItem);
                  }}
                  style={[
                    styles.addPhotoBadge,
                    {
                      borderColor: colors.borderDefault,
                      backgroundColor: colors.bgElevated,
                    },
                  ]}
                >
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    + Photo ({detailPhoto ? '1' : '0'}/5)
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* 2x2 Spec Grid matching Figma 07.3 */}
            <View style={styles.specRow}>
              <View style={[styles.specBox, { backgroundColor: colors.bgElevated }]}>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>Color</Text>
                <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                  {detailColor || '—'}
                </Text>
              </View>
              <View style={[styles.specBox, { backgroundColor: colors.bgElevated }]}>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>Weight</Text>
                <Text style={{ color: primitives.yellow300, fontSize: 14, fontWeight: '700' }}>
                  {formatWeight(detailWeight)}
                </Text>
              </View>
            </View>

            <View style={styles.specRow}>
              <View style={[styles.specBox, { backgroundColor: colors.bgElevated }]}>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                  {isAdminCarnetView ? 'Value (ATA Carnet)' : 'Value (private)'}
                </Text>
                <Text style={{ color: primitives.cyan300, fontSize: 14, fontWeight: '700' }}>
                  {priv.estimated_value != null
                    ? `${priv.currency ?? 'EUR'} ${Number(priv.estimated_value).toLocaleString()}`
                    : 'Not set'}
                </Text>
              </View>
              <View style={[styles.specBox, { backgroundColor: colors.bgElevated }]}>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                  {isAdminCarnetView ? 'Serial no. (ATA Carnet)' : 'Serial no. (private)'}
                </Text>
                <Text style={{ color: primitives.magenta300, fontSize: 14, fontWeight: '700' }}>
                  {priv.serial_number || '—'}
                </Text>
              </View>
            </View>

            {detailNotes ? (
              <View style={[styles.noteDisplay, { backgroundColor: colors.bgElevated }]}>
                <Text style={{ color: colors.textMuted, fontSize: 11 }}>Identifying note</Text>
                <Text style={{ color: colors.textPrimary, fontSize: 13, lineHeight: 19 }}>
                  {detailNotes}
                </Text>
              </View>
            ) : null}

            {!canEditThisDetail ? (
              <Text style={{ color: colors.textMuted, fontSize: 11, lineHeight: 16 }}>
                {isAdminCarnetView
                  ? 'Visible to band admins for ATA Carnet preparation. Only the equipment owner can edit this item.'
                  : 'Only the equipment owner can edit or remove this item.'}
              </Text>
            ) : null}
          </View>

          {/* Share with bands (single record) card — ONLY for the owner's personal gear */}
          {selectedPersonalItem ? (
            <>
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                ]}
              >
                <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                  Share with bands (single record)
                </Text>

                {bands.map((b) => {
                  const active = activeAccesses.find((a) => a.band_id === b.band_id);
                  return (
                    <View key={b.band_id} style={styles.shareToggleRow}>
                      <View style={styles.shareBandLabel}>
                        <View style={[styles.bandDot, { backgroundColor: b.band.color_hex }]} />
                        <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '600' }}>
                          {b.band.name}
                        </Text>
                      </View>
                      <Switch
                        value={Boolean(active)}
                        onValueChange={(next) => {
                          if (next) {
                            shareMutation.mutate({
                              equipmentId: selectedPersonalItem.id,
                              bandId: b.band_id,
                            });
                          } else if (active) {
                            revokeMutation.mutate(active.id);
                          }
                        }}
                        trackColor={{ false: colors.bgInteractive, true: primitives.emerald500 }}
                        thumbColor={primitives.white}
                      />
                    </View>
                  );
                })}

                <Text style={{ color: colors.textMuted, fontSize: 11, lineHeight: 16 }}>
                  Band admins can view value and serial number on shared gear for ATA Carnet preparation.
                </Text>
              </View>

              {activeAccesses.length > 0 ? (
                <Pressable
                  onPress={() => {
                    Alert.alert(
                      'Revoke all band access',
                      'Stop sharing this item with all bands?',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Revoke',
                          style: 'destructive',
                          onPress: () => {
                            for (const acc of activeAccesses) revokeMutation.mutate(acc.id);
                          },
                        },
                      ]
                    );
                  }}
                  style={styles.coralCta}
                >
                  <Text style={styles.coralCtaText}>Revoke band access</Text>
                </Pressable>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  // =========================================================================
  // 05.3 EQUIPMENT INVENTORY LIST (with Unified Swipe Left->Right Edit, Right->Left Delete)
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
            ← Back
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Title + Primary CTA on the Title row (well below top-right bezel) */}
        <View style={styles.titleActionRow}>
          <Text style={[styles.h1, { color: colors.textPrimary }]}>{t.equipment.title}</Text>
          <TouchableOpacity
            activeOpacity={0.8}
            hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
            onPress={view === 'groups' ? openNewGroupForm : openAddForm}
            style={[styles.addGearPill, { backgroundColor: primitives.cyan400 }]}
          >
            <Text style={{ color: primitives.neutral950, fontSize: 13, fontWeight: '800' }}>
              {view === 'groups' ? `+ ${tr('New group', 'Nova grupa')}` : `+ ${tr('Add gear', 'Dodaj opremu')}`}
            </Text>
          </TouchableOpacity>
        </View>

        {/* 3-Segment Control: Personal | Band | Groups */}
        <View
          style={[
            styles.segmentBar,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          {(
            [
              { key: 'personal', label: tr('Personal', 'Lična') },
              { key: 'band', label: tr('Band', 'Bend') },
              { key: 'groups', label: `${tr('Groups', 'Grupe')} (${equipmentGroups.length})` },
            ] as const
          ).map((seg) => {
            const active = view === seg.key;
            return (
              <Pressable
                key={seg.key}
                onPress={() => {
                  setView(seg.key);
                  setCategoryFilter('all');
                }}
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

        {/* 2-Column Bento Stats (Figma 05.3: Cyan Value + Yellow Weight) */}
        {view !== 'groups' ? (
          <View style={styles.statsRow}>
            <View
              style={[
                styles.statCard,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
              ]}
            >
              <Text style={{ color: primitives.cyan400, fontSize: 21, fontWeight: '800' }}>
                {summaryStats.currency} {summaryStats.totalVal.toLocaleString()}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                {tr('Total value', 'Ukupna vrednost')}{summaryStats.missingVal > 0 ? ` (${summaryStats.missingVal} ${tr('missing', 'nedostaje')})` : ''}
              </Text>
            </View>
            <View
              style={[
                styles.statCard,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
              ]}
            >
              <Text style={{ color: primitives.yellow500, fontSize: 21, fontWeight: '800' }}>
                {summaryStats.totalWeight.toFixed(1)} kg
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>{tr('Total gear weight', 'Ukupna težina opreme')}</Text>
            </View>
          </View>
        ) : null}

        {/* Dynamic Category Filter Pills (ONLY shows categories present in the user's current list!) */}
        {view !== 'groups' && availableCategories.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterPillRow}
          >
            <Pressable
              onPress={() => setCategoryFilter('all')}
              style={[
                styles.filterPill,
                {
                  backgroundColor:
                    activeCategoryFilter === 'all' ? primitives.cyan400 : colors.bgSurface,
                  borderColor:
                    activeCategoryFilter === 'all' ? primitives.cyan400 : colors.borderSubtle,
                },
              ]}
            >
              <Text
                style={{
                  color:
                    activeCategoryFilter === 'all' ? primitives.neutral950 : colors.textSecondary,
                  fontSize: 12,
                  fontWeight: '700',
                }}
              >
                {tr('All', 'Sve')}
              </Text>
            </Pressable>
            {availableCategories.map((c) => {
              const active = activeCategoryFilter === c.id;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setCategoryFilter(c.id)}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: active ? primitives.cyan400 : colors.bgSurface,
                      borderColor: active ? primitives.cyan400 : colors.borderSubtle,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: active ? primitives.neutral950 : colors.textSecondary,
                      fontSize: 12,
                      fontWeight: '700',
                    }}
                  >
                    {c.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '600', marginTop: -4 }}>
          {view === 'groups'
            ? 'Bundle gear into gig rigs • Swipe right to edit • Swipe left to delete'
            : 'Swipe right to edit • Swipe left to delete • Tap to open details'}
        </Text>

        {view === 'groups' ? (
          groupsLoading ? (
            <ActivityIndicator color={colors.brandSecondary} style={{ marginTop: 24 }} />
          ) : equipmentGroups.length === 0 ? (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Layers size={18} color={primitives.cyan400} />
                <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                  {tr('No gear groups yet', 'Još nema grupa opreme')}
                </Text>
              </View>
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                {tr(
                  'Select multiple items from your equipment list to create reusable rig combos and assign them to a band or upcoming gig.',
                  'Izaberi više stavki sa spiska opreme da napraviš komplete i povežeš ih sa bendom ili svirkom.'
                )}
              </Text>
              <Pressable onPress={openNewGroupForm} style={styles.emeraldCta}>
                <Text style={styles.emeraldCtaText}>+ {tr('Create first gear group', 'Napravi prvu grupu opreme')}</Text>
              </Pressable>
            </View>
          ) : (
            equipmentGroups.map((grp) => {
              const isGroupOwner = grp.owner_user_id === userId;
              const validItems = grp.items.map((i) => i.equipment).filter(Boolean);
              const totalWeight = validItems.reduce(
                (sum, eq) => sum + (eq?.weight_kg != null ? Number(eq.weight_kg) * (eq.quantity || 1) : 0),
                0
              );
              const totalVal = validItems.reduce((sum, eq) => {
                const pd = eq ? getPrivateDetails(eq) : {};
                return sum + (pd.estimated_value != null ? Number(pd.estimated_value) : 0);
              }, 0);

              return (
                <SwipeSongCard
                  key={grp.id}
                  enabled={isGroupOwner}
                  onEdit={() => openEditGroupForm(grp)}
                  onDelete={() => confirmDeleteGroup(grp)}
                >
                  <Pressable
                    onPress={() => (isGroupOwner ? openEditGroupForm(grp) : undefined)}
                    style={[
                      styles.card,
                      {
                        backgroundColor: colors.bgSurface,
                        borderColor: 'rgba(138, 56, 245, 0.55)',
                        borderWidth: 1.25,
                      },
                    ]}
                  >
                    <View style={styles.pillRow}>
                      {grp.band ? (
                        <View style={[styles.tagPill, { backgroundColor: primitives.magenta900 }]}>
                          <Text style={{ color: primitives.magenta300, fontSize: 11, fontWeight: '700' }}>
                            {grp.band.name}
                          </Text>
                        </View>
                      ) : (
                        <View style={[styles.tagPill, { backgroundColor: primitives.cyan900 }]}>
                          <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                            Personal rig
                          </Text>
                        </View>
                      )}
                      {grp.event ? (
                        <View style={[styles.tagPill, { backgroundColor: primitives.yellow900 }]}>
                          <Text style={{ color: primitives.yellow300, fontSize: 11, fontWeight: '700' }}>
                            {grp.event.title} • {formatShortDate(grp.event.start_at)}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800', flex: 1 }}>
                        {grp.name}
                      </Text>
                      <TouchableOpacity
                        activeOpacity={0.8}
                        disabled={exportingPdf}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        onPress={(e) => {
                          e.stopPropagation?.();
                          handleExportGroup(grp);
                        }}
                        style={[
                          styles.editPill,
                          {
                            backgroundColor: 'rgba(23, 59, 70, 0.85)',
                            borderColor: primitives.cyan500,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 5,
                            opacity: exportingPdf ? 0.6 : 1,
                          },
                        ]}
                      >
                        <Share2 size={12} color={primitives.cyan300} />
                        <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                          {exportingPdf ? '...' : tr('Export PDF', 'Izvezi PDF')}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <Text style={{ color: primitives.cyan300, fontSize: 12, fontWeight: '700' }}>
                      {validItems.length} item{validItems.length === 1 ? '' : 's'} •{' '}
                      {totalWeight.toFixed(1)} kg
                      {totalVal > 0 ? ` • EUR ${totalVal.toLocaleString()}` : ''}
                    </Text>

                    {validItems.length > 0 ? (
                      <View style={styles.pillRow}>
                        {validItems.slice(0, 5).map((eq) => (
                          <View
                            key={eq!.id}
                            style={[styles.tagPill, { backgroundColor: colors.bgElevated }]}
                          >
                            <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '600' }}>
                              {eq!.name}
                            </Text>
                          </View>
                        ))}
                        {validItems.length > 5 ? (
                          <View style={[styles.tagPill, { backgroundColor: colors.bgElevated }]}>
                            <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '600' }}>
                              +{validItems.length - 5} more
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    ) : null}

                    {grp.notes ? (
                      <Text style={{ color: colors.textMuted, fontSize: 12 }}>{grp.notes}</Text>
                    ) : null}
                  </Pressable>
                </SwipeSongCard>
              );
            })
          )
        ) : view === 'personal' ? (
          personalLoading ? (
            <ActivityIndicator color={colors.brandSecondary} style={{ marginTop: 24 }} />
          ) : filteredPersonalGear.length === 0 ? (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
              ]}
            >
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                No personal gear saved yet. Tap “+ Add gear” once and share it across any of your
                bands.
              </Text>
              <Pressable onPress={openAddForm} style={styles.emeraldCta}>
                <Text style={styles.emeraldCtaText}>+ Add your first gear</Text>
              </Pressable>
            </View>
          ) : (
            filteredPersonalGear.map((item) => {
              const priv = getPrivateDetails(item);
              const accesses = (item.band_access ?? []) as Array<{
                id: string;
                band_id: string;
                revoked_at: string | null;
              }>;
              const activeCount = accesses.filter((a) => !a.revoked_at).length;

              return (
                <SwipeSongCard
                  key={item.id}
                  enabled
                  onEdit={() => openEditPersonal(item)}
                  onDelete={() => confirmDeleteGear(item.id, item.name)}
                >
                  <Pressable
                    onPress={() => {
                      setSelectedGearId(item.id);
                      setSelectedBandGearItem(null);
                      setMode('detail');
                    }}
                    style={[
                      styles.card,
                      {
                        backgroundColor: colors.bgSurface,
                        borderColor:
                          activeCount > 0 ? 'rgba(70, 187, 202, 0.7)' : colors.borderSubtle,
                        borderWidth: activeCount > 0 ? 1.25 : 1,
                      },
                    ]}
                  >
                    <View style={styles.pillRow}>
                      <View style={[styles.tagPill, { backgroundColor: primitives.cyan900 }]}>
                        <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                          {activeCount > 0
                            ? `Shared with ${activeCount} band${activeCount === 1 ? '' : 's'}`
                            : 'Private only'}
                        </Text>
                      </View>
                      <View style={[styles.tagPill, { backgroundColor: colors.bgElevated }]}>
                        <Text
                          style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '600' }}
                        >
                          {CATEGORIES.find((c) => c.id === item.category)?.label ?? item.category}
                        </Text>
                      </View>
                    </View>

                    <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '700' }}>
                      {item.name}
                    </Text>

                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                      Qty {item.quantity}
                      {priv.serial_number ? ' (serialized)' : ''}
                      {item.weight_kg != null ? ` • ${item.weight_kg} kg` : ''}
                      {priv.estimated_value != null
                        ? ` • ${priv.currency ?? 'EUR'} ${Number(priv.estimated_value).toLocaleString()}`
                        : ''}
                    </Text>
                  </Pressable>
                </SwipeSongCard>
              );
            })
          )
        ) : bandLoading ? (
          <ActivityIndicator color={colors.brandSecondary} style={{ marginTop: 24 }} />
        ) : filteredBandGear.length === 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              No band equipment listed yet.
            </Text>
          </View>
        ) : (
          filteredBandGear.map((item) => {
            const isOwnPersonalItem =
              item.ownership_type === 'personal' && item.owner_user_id === userId;
            const canManage =
              isOwnPersonalItem || (item.ownership_type === 'band' && isAdmin);

            return (
              <SwipeSongCard
                key={item.equipment_id}
                enabled={canManage}
                onEdit={() => openEditBandItem(item)}
                onDelete={() => confirmDeleteGear(item.equipment_id, item.name)}
              >
                <Pressable
                  onPress={() => {
                    if (isOwnPersonalItem) {
                      setSelectedGearId(item.equipment_id);
                      setSelectedBandGearItem(null);
                      setMode('detail');
                    } else {
                      setSelectedGearId(null);
                      setSelectedBandGearItem(item);
                      setMode('detail');
                    }
                  }}
                  style={[
                    styles.card,
                    { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                  ]}
                >
                  <View style={styles.pillRow}>
                    <View style={[styles.tagPill, { backgroundColor: primitives.cyan900 }]}>
                      <Text style={{ color: primitives.cyan300, fontSize: 11, fontWeight: '700' }}>
                        {CATEGORIES.find((c) => c.id === item.category)?.label ??
                          item.category.replace('_', ' ')}
                      </Text>
                    </View>
                    <View style={[styles.tagPill, { backgroundColor: colors.bgElevated }]}>
                      <Text
                        style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '600' }}
                      >
                        {item.owner_display_name}
                      </Text>
                    </View>
                    {isAdmin && item.ownership_type === 'personal' && !isOwnPersonalItem ? (
                      <View style={[styles.tagPill, { backgroundColor: primitives.yellow900 }]}>
                        <Text style={{ color: primitives.yellow300, fontSize: 10, fontWeight: '700' }}>
                          ATA Carnet
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '700' }}>
                    {item.name}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    Qty {item.quantity} • {formatWeight(item.weight_kg)}
                    {item.color ? ` • ${item.color}` : ''}
                    {item.estimated_value != null
                      ? ` • ${item.currency ?? 'EUR'} ${Number(item.estimated_value).toLocaleString()}`
                      : ''}
                    {item.serial_number ? ` • S/N ${item.serial_number}` : ''}
                  </Text>
                </Pressable>
              </SwipeSongCard>
            );
          })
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
    paddingTop: 22,
    paddingBottom: 8,
    zIndex: 20,
  },
  scrollContent: { paddingHorizontal: spacing.lg, paddingTop: 4, paddingBottom: 48, gap: 14 },
  filterPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  filterPill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  comboSummaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  groupSelectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: 16,
    borderWidth: 1,
  },
  checkboxBox: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { paddingHorizontal: spacing.lg, paddingTop: 22, paddingBottom: 48, gap: 14 },
  photosCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 13,
    gap: 10,
  },
  photosHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  photoActionPills: { flexDirection: 'row', gap: 6 },
  photoActionPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  photoSlotsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  photoThumbSlot: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  photoThumbImg: {
    width: '100%',
    height: '100%',
  },
  photoRemoveBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(22, 20, 33, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverTag: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(22, 20, 33, 0.72)',
    paddingVertical: 2,
    alignItems: 'center',
  },
  coverTagText: {
    color: primitives.white,
    fontSize: 9,
    fontWeight: '700',
  },
  emptyPhotoSlot: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 12,
    borderWidth: 1.25,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  conditionPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 38,
  },
  h1: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  titleActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  addGearPill: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: radii.full,
  },
  editPill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  stepPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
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
  statsRow: { flexDirection: 'row', gap: 10 },
  statCard: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    gap: 4,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  detailCard: {
    borderRadius: 22,
    borderWidth: 1.25,
    padding: 18,
    gap: 12,
  },
  detailTitle: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  detailPhotoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  detailPhotoThumb: {
    width: 56,
    height: 44,
    borderRadius: 10,
    overflow: 'hidden',
  },
  addPhotoBadge: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  specRow: { flexDirection: 'row', gap: 10 },
  specBox: {
    flex: 1,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  noteDisplay: {
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  pillRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  tagPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  field: { gap: 6 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontSize: 13, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
  },
  swatchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  swatch: { width: 26, height: 26, borderRadius: 999 },
  row: { flexDirection: 'row', gap: 10 },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  inlineInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.md,
    paddingLeft: 12,
    paddingRight: 6,
    minHeight: 46,
    gap: 6,
  },
  inlineTextInput: { flex: 1, fontSize: 14, fontWeight: '600' },
  unitPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.sm,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
    minWidth: 46,
  },
  unitBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.sm,
  },
  multilineInput: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 92,
    textAlignVertical: 'top',
    fontSize: 14,
  },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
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
  shareToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  shareBandLabel: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bandDot: { width: 10, height: 10, borderRadius: 999 },
  coralCta: {
    backgroundColor: primitives.coral500,
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coralCtaText: { color: primitives.white, fontSize: 14, fontWeight: '800' },
});
