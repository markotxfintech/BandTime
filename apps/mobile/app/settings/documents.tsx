import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Calendar, Camera, FileText, Share2, Shield, X } from 'lucide-react-native';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { DatePickerModal } from '@/components/DatePickerModal';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import {
  displayDMYToIso,
  formatDateInputDMY,
  isoToDisplayDMY,
} from '@/lib/inputMasks';
import {
  buildPersonalDocumentsPdfHtml,
  deleteUserPersonalDocument,
  DOCUMENT_TYPE_LABELS,
  fetchDocumentShareLogs,
  fetchUserPersonalDocuments,
  logDocumentShare,
  upsertUserPersonalDocument,
  type PersonalDocumentType,
  type UserPersonalDocument,
} from '@/api/documents';
import { primitives, radii, spacing } from '@/theme/tokens';

const DOC_ORDER: PersonalDocumentType[] = ['passport', 'personal_id', 'musician_license'];

export default function PersonalDocumentsScreen() {
  const { colors } = useTheme();
  const { tr } = useI18n();
  const { user, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ userId?: string; name?: string }>();

  const targetUserId =
    (Array.isArray(params.userId) ? params.userId[0] : params.userId) ?? user?.id ?? null;
  const isSelf = Boolean(user && targetUserId === user.id);
  const selfDisplayName =
    (typeof user?.user_metadata?.first_name === 'string'
      ? `${user.user_metadata.first_name} ${user.user_metadata.last_name ?? ''}`.trim()
      : null) ||
    user?.email ||
    'Member';
  const targetDisplayName =
    (Array.isArray(params.name) ? params.name[0] : params.name) || selfDisplayName;

  const [editingType, setEditingType] = useState<PersonalDocumentType | null>(null);
  const [fullName, setFullName] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [personalIdNumber, setPersonalIdNumber] = useState('');
  const [address, setAddress] = useState('');
  const [issuedBy, setIssuedBy] = useState('');
  const [issuedDate, setIssuedDate] = useState('');
  const [validThruDate, setValidThruDate] = useState('');
  const [photoFront, setPhotoFront] = useState<string | null>(null);
  const [photoBack, setPhotoBack] = useState<string | null>(null);
  const [datePickerTarget, setDatePickerTarget] = useState<'issued' | 'valid' | null>(null);
  const [exportingKey, setExportingKey] = useState<string | null>(null);

  const { data: documents = [], isLoading } = useQuery({
    queryKey: ['personal-documents', targetUserId],
    queryFn: () => fetchUserPersonalDocuments(targetUserId!),
    enabled: Boolean(targetUserId),
  });

  const { data: shareLogs = [] } = useQuery({
    queryKey: ['document-share-logs', targetUserId],
    queryFn: () => fetchDocumentShareLogs(targetUserId!),
    enabled: Boolean(targetUserId),
  });

  const docsByType = useMemo(() => {
    const map: Partial<Record<PersonalDocumentType, UserPersonalDocument>> = {};
    for (const d of documents) map[d.document_type] = d;
    return map;
  }, [documents]);

  const openEditor = (type: PersonalDocumentType) => {
    const existing = docsByType[type];
    setEditingType(type);
    setFullName(existing?.full_name ?? selfDisplayName);
    setDocumentNumber(existing?.document_number ?? '');
    setPersonalIdNumber(existing?.personal_id_number ?? '');
    setAddress(existing?.address ?? '');
    setIssuedBy(existing?.issued_by ?? '');
    setIssuedDate(existing?.issued_date ? isoToDisplayDMY(existing.issued_date) : '');
    setValidThruDate(existing?.valid_thru_date ? isoToDisplayDMY(existing.valid_thru_date) : '');
    setPhotoFront(existing?.photo_front_path ?? null);
    setPhotoBack(existing?.photo_back_path ?? null);
  };

  const pickPhoto = async (side: 'front' | 'back', source: 'camera' | 'library') => {
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Camera permission required', 'Allow camera access to scan your document.');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.45,
        base64: true,
      });
      if (!res.canceled && res.assets[0]) {
        const asset = res.assets[0];
        const dataUri = asset.base64
          ? `data:image/jpeg;base64,${asset.base64}`
          : asset.uri;
        if (side === 'front') setPhotoFront(dataUri);
        else setPhotoBack(dataUri);
      }
      return;
    }

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Photos permission required', 'Allow photo library access to attach document images.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.45,
      base64: true,
    });
    if (!res.canceled && res.assets[0]) {
      const asset = res.assets[0];
      const dataUri = asset.base64
        ? `data:image/jpeg;base64,${asset.base64}`
        : asset.uri;
      if (side === 'front') setPhotoFront(dataUri);
      else setPhotoBack(dataUri);
    }
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!user || !editingType) throw new Error('Sign in required');
      await upsertUserPersonalDocument({
        userId: user.id,
        documentType: editingType,
        fullName: editingType === 'passport' ? fullName : null,
        documentNumber,
        personalIdNumber: editingType === 'personal_id' ? personalIdNumber : null,
        address: editingType === 'personal_id' ? address : null,
        issuedBy: editingType === 'passport' || editingType === 'musician_license' ? issuedBy : null,
        issuedDate:
          editingType === 'passport' ? (issuedDate.trim() ? displayDMYToIso(issuedDate) : null) : null,
        validThruDate: validThruDate.trim() ? displayDMYToIso(validThruDate) : null,
        photoFrontPath: photoFront,
        photoBackPath: editingType === 'personal_id' ? photoBack : null,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['personal-documents', targetUserId] });
      setEditingType(null);
    },
    onError: (err: Error) => Alert.alert('Could not save document', err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (docId: string) => deleteUserPersonalDocument(docId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['personal-documents', targetUserId] });
      setEditingType(null);
    },
    onError: (err: Error) => Alert.alert('Could not remove document', err.message),
  });

  const handleExportDocuments = async (docsToExport: UserPersonalDocument[], key: string) => {
    if (!user || !targetUserId || docsToExport.length === 0) return;
    setExportingKey(key);
    try {
      const exportedByName = selfDisplayName;

      const html = buildPersonalDocumentsPdfHtml({
        ownerName: targetDisplayName,
        exportedByName,
        bandName: activeBand?.band.name ?? null,
        documents: docsToExport,
      });

      const { uri } = await Print.printToFileAsync({ html });

      // Log every share/export on the backend (immutable audit trail)
      await logDocumentShare({
        documentOwnerId: targetUserId,
        sharedByUserId: user.id,
        bandId: activeBandId,
        documentTypes: docsToExport.map((d) => d.document_type),
        exportFormat: 'pdf',
      });
      queryClient.invalidateQueries({ queryKey: ['document-share-logs', targetUserId] });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: `Share ${targetDisplayName} documents`,
          UTI: 'com.adobe.pdf',
        });
      } else {
        Alert.alert('Export ready', `PDF saved to ${uri} and logged on backend.`);
      }
    } catch (err) {
      Alert.alert('Export failed', err instanceof Error ? err.message : 'Unable to export PDF');
    } finally {
      setExportingKey(null);
    }
  };

  // =========================================================================
  // DOCUMENT EDITOR VIEW (Self only)
  // =========================================================================
  if (editingType) {
    const existing = docsByType[editingType];
    const isPersonalId = editingType === 'personal_id';
    const isPassport = editingType === 'passport';

    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        <View style={styles.fixedHeader}>
          <TouchableOpacity
            activeOpacity={0.75}
            hitSlop={{ top: 10, bottom: 12, left: 12, right: 16 }}
            onPress={() => setEditingType(null)}
          >
            <Text style={{ color: colors.textMuted, fontSize: 15, fontWeight: '600' }}>
              ← {tr('Cancel', 'Otkaži')}
            </Text>
          </TouchableOpacity>
          <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
            {DOCUMENT_TYPE_LABELS[editingType]}
          </Text>
          <View style={{ width: 64 }} />
        </View>

        <KeyboardAwareScrollView contentContainerStyle={styles.scrollContent}>
          {/* Photo Upload Card(s) */}
          <View
            style={[
              styles.card,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
              {isPersonalId ? tr('Document photos (front & back)', 'Slike dokumenta (prednja i zadnja strana)') : tr('Document photo (1 photo)', 'Slika dokumenta (1 slika)')}
            </Text>

            <View style={styles.photoRow}>
              {/* Front / Single photo slot */}
              <View style={{ flex: 1, gap: 8 }}>
                <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '600' }}>
                  {isPersonalId ? tr('Front side', 'Prednja strana') : tr('Photo', 'Fotografija')}
                </Text>
                {photoFront ? (
                  <View style={styles.photoPreviewWrap}>
                    <Image source={{ uri: photoFront }} style={styles.photoPreview} />
                    <TouchableOpacity
                      onPress={() => setPhotoFront(null)}
                      style={styles.removePhotoBtn}
                    >
                      <X size={12} color={primitives.white} />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.photoBtnRow}>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => void pickPhoto('front', 'camera')}
                      style={[styles.photoPickBtn, { backgroundColor: primitives.cyan900 }]}
                    >
                      <Camera size={14} color={primitives.cyan300} />
                      <Text style={{ color: primitives.cyan300, fontSize: 12, fontWeight: '700' }}>
                        {tr('Camera', 'Kamera')}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => void pickPhoto('front', 'library')}
                      style={[styles.photoPickBtn, { backgroundColor: primitives.violet900 }]}
                    >
                      <Text style={{ color: primitives.violet300, fontSize: 12, fontWeight: '700' }}>
                        {tr('Library', 'Galerija')}
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

              {/* Back photo slot (Personal ID only) */}
              {isPersonalId ? (
                <View style={{ flex: 1, gap: 8 }}>
                  <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '600' }}>
                    {tr('Back side', 'Zadnja strana')}
                  </Text>
                  {photoBack ? (
                    <View style={styles.photoPreviewWrap}>
                      <Image source={{ uri: photoBack }} style={styles.photoPreview} />
                      <TouchableOpacity
                        onPress={() => setPhotoBack(null)}
                        style={styles.removePhotoBtn}
                      >
                        <X size={12} color={primitives.white} />
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <View style={styles.photoBtnRow}>
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => void pickPhoto('back', 'camera')}
                        style={[styles.photoPickBtn, { backgroundColor: primitives.cyan900 }]}
                      >
                        <Camera size={14} color={primitives.cyan300} />
                        <Text style={{ color: primitives.cyan300, fontSize: 12, fontWeight: '700' }}>
                          Camera
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={() => void pickPhoto('back', 'library')}
                        style={[styles.photoPickBtn, { backgroundColor: primitives.violet900 }]}
                      >
                        <Text style={{ color: primitives.violet300, fontSize: 12, fontWeight: '700' }}>
                          Library
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              ) : null}
            </View>
          </View>

          {/* Passport Name */}
          {isPassport ? (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>{tr('Full name', 'Ime i prezime')}</Text>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder={tr('Full name as printed on passport', 'Ime i prezime kao u pasošu')}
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
          ) : null}

          {/* Document Number */}
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>
              {isPassport
                ? tr('Passport number', 'Broj pasoša')
                : isPersonalId
                ? tr('ID number', 'Broj lične karte')
                : tr('License number', 'Broj licence')}
            </Text>
            <TextInput
              value={documentNumber}
              onChangeText={setDocumentNumber}
              autoCapitalize="characters"
              placeholder={isPassport ? 'e.g. 012345678' : 'Document number'}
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

          {/* Personal ID Number & Address */}
          {isPersonalId ? (
            <>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.textPrimary }]}>
                  Personal ID number
                </Text>
                <TextInput
                  value={personalIdNumber}
                  onChangeText={setPersonalIdNumber}
                  placeholder="National personal ID / JMBG"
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
                <Text style={[styles.label, { color: colors.textPrimary }]}>Address</Text>
                <TextInput
                  value={address}
                  onChangeText={setAddress}
                  placeholder="Street, city, country"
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
            </>
          ) : null}

          {/* Issued by (Passport & Musician License) */}
          {!isPersonalId ? (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>Issued by</Text>
              <TextInput
                value={issuedBy}
                onChangeText={setIssuedBy}
                placeholder={isPassport ? 'e.g. MUP RS / Issuing authority' : 'Issuing union / guild'}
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
          ) : null}

          {/* Date Issued (Passport only) — tap numbers to type, tap calendar icon for modal */}
          {isPassport ? (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textPrimary }]}>Date issued</Text>
              <View
                style={[
                  styles.dateInputRow,
                  { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
                ]}
              >
                <TextInput
                  value={issuedDate}
                  onChangeText={(txt) => setIssuedDate(formatDateInputDMY(txt))}
                  placeholder="DD/MM/YYYY"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="number-pad"
                  maxLength={10}
                  returnKeyType="done"
                  style={{
                    flex: 1,
                    color: colors.textPrimary,
                    fontSize: 14,
                    fontWeight: issuedDate ? '600' : '400',
                    paddingVertical: 10,
                  }}
                />
                <Pressable
                  onPress={() => setDatePickerTarget('issued')}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Pick issue date from calendar"
                  style={{
                    paddingLeft: 10,
                    paddingVertical: 8,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Calendar size={18} color={colors.brandSecondary} />
                </Pressable>
              </View>
            </View>
          ) : null}

          {/* Valid Thru Date (All 3) — tap numbers to type, tap calendar icon for modal */}
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textPrimary }]}>Valid thru date</Text>
            <View
              style={[
                styles.dateInputRow,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
              ]}
            >
              <TextInput
                value={validThruDate}
                onChangeText={(txt) => setValidThruDate(formatDateInputDMY(txt))}
                placeholder="DD/MM/YYYY"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                maxLength={10}
                returnKeyType="done"
                style={{
                  flex: 1,
                  color: colors.textPrimary,
                  fontSize: 14,
                  fontWeight: validThruDate ? '600' : '400',
                  paddingVertical: 10,
                }}
              />
              <Pressable
                onPress={() => setDatePickerTarget('valid')}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Pick valid thru date from calendar"
                style={{
                  paddingLeft: 10,
                  paddingVertical: 8,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Calendar size={18} color={colors.brandSecondary} />
              </Pressable>
            </View>
          </View>

          <Pressable
            onPress={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            style={[styles.emeraldCta, { opacity: saveMutation.isPending ? 0.6 : 1 }]}
          >
            <Text style={styles.emeraldCtaText}>
              {saveMutation.isPending ? 'Saving...' : 'Save document'}
            </Text>
          </Pressable>

          {existing ? (
            <Pressable
              onPress={() => {
                Alert.alert(
                  `Remove ${DOCUMENT_TYPE_LABELS[editingType]}`,
                  'Delete this saved document and its attached photo(s)?',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete',
                      style: 'destructive',
                      onPress: () => deleteMutation.mutate(existing.id),
                    },
                  ]
                );
              }}
              style={[
                styles.deleteDocBtn,
                { backgroundColor: primitives.coral900, borderColor: primitives.coral500 },
              ]}
            >
              <Text style={{ color: primitives.coral400, fontSize: 13, fontWeight: '700' }}>
                Remove document
              </Text>
            </Pressable>
          ) : null}
        </KeyboardAwareScrollView>

        <DatePickerModal
          visible={datePickerTarget !== null}
          mode="single"
          title={datePickerTarget === 'issued' ? 'Date issued' : 'Valid thru date'}
          startDate={(() => {
            const candidate = datePickerTarget === 'issued' ? issuedDate : validThruDate;
            return displayDMYToIso(candidate) ?? new Date().toISOString().slice(0, 10);
          })()}
          onClose={() => setDatePickerTarget(null)}
          onConfirm={({ startDate }) => {
            if (datePickerTarget === 'issued') setIssuedDate(isoToDisplayDMY(startDate));
            else setValidThruDate(isoToDisplayDMY(startDate));
          }}
        />
      </SafeAreaView>
    );
  }

  // =========================================================================
  // MAIN PERSONAL DOCUMENTS LIST & EXPORT VIEW
  // =========================================================================
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <View style={styles.fixedHeader}>
        <TouchableOpacity
          activeOpacity={0.75}
          hitSlop={{ top: 10, bottom: 12, left: 12, right: 16 }}
          onPress={() => router.back()}
        >
          <Text style={{ color: colors.brandSecondary, fontSize: 15, fontWeight: '700' }}>
            ← Back
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Title + Upper-right Export All pill (matching Equipment layout) */}
        <View style={styles.titleActionRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.h1, { color: colors.textPrimary }]}>Personal documents</Text>
            {!isSelf ? (
              <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '600' }}>
                {targetDisplayName} • Admin read-only view
              </Text>
            ) : null}
          </View>
          {documents.length > 0 ? (
            <TouchableOpacity
              activeOpacity={0.8}
              hitSlop={{ top: 10, bottom: 10, left: 12, right: 12 }}
              disabled={exportingKey !== null}
              onPress={() => void handleExportDocuments(documents, 'all')}
              style={[styles.exportAllPill, { backgroundColor: primitives.cyan400 }]}
            >
              <Text style={{ color: primitives.neutral950, fontSize: 13, fontWeight: '800' }}>
                {exportingKey === 'all' ? 'Exporting...' : 'Export all'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Privacy Notice */}
        <View
          style={[
            styles.privacyBanner,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <Shield size={16} color={primitives.emerald400} />
          <Text style={{ color: colors.textSecondary, fontSize: 12, flex: 1, lineHeight: 17 }}>
            Visible only to you and your band admins for visas &amp; road trips. Every export or
            share is logged on the backend.
          </Text>
        </View>

        {isLoading ? (
          <ActivityIndicator color={colors.brandSecondary} style={{ marginTop: 24 }} />
        ) : (
          DOC_ORDER.map((docType) => {
            const doc = docsByType[docType];
            const isPersonalId = docType === 'personal_id';
            const isPassport = docType === 'passport';
            const photoCount =
              (doc?.photo_front_path ? 1 : 0) + (isPersonalId && doc?.photo_back_path ? 1 : 0);

            return (
              <View
                key={docType}
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: doc ? 'rgba(70, 187, 202, 0.55)' : colors.borderSubtle,
                    borderWidth: doc ? 1.25 : 1,
                  },
                ]}
              >
                <View style={styles.docHeaderRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                    <FileText size={17} color={doc ? primitives.cyan400 : colors.textMuted} />
                    <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '800' }}>
                      {DOCUMENT_TYPE_LABELS[docType]}
                    </Text>
                  </View>
                  {isSelf ? (
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => openEditor(docType)}
                      style={[
                        styles.miniActionPill,
                        {
                          backgroundColor: doc ? colors.bgElevated : primitives.magenta900,
                          borderColor: doc ? colors.borderDefault : primitives.magenta500,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: doc ? colors.textPrimary : primitives.magenta300,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {doc ? 'Edit' : '+ Add'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {!doc ? (
                  <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                    {isSelf
                      ? `No ${DOCUMENT_TYPE_LABELS[docType].toLowerCase()} added yet.`
                      : 'Not provided by member.'}
                  </Text>
                ) : (
                  <>
                    {/* Photo Thumbnails */}
                    {photoCount > 0 ? (
                      <View style={styles.thumbRow}>
                        {doc.photo_front_path ? (
                          <Image
                            source={{ uri: doc.photo_front_path }}
                            style={styles.cardThumb}
                          />
                        ) : null}
                        {isPersonalId && doc.photo_back_path ? (
                          <Image
                            source={{ uri: doc.photo_back_path }}
                            style={styles.cardThumb}
                          />
                        ) : null}
                      </View>
                    ) : null}

                    {/* Field Summary */}
                    <View style={styles.metaGrid}>
                      {isPassport ? (
                        <>
                          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                            Name: <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{doc.full_name || '—'}</Text>
                          </Text>
                          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                            Number: <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{doc.document_number || '—'}</Text>
                          </Text>
                          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                            Issued: <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{doc.issued_date || '—'}</Text> • Valid thru:{' '}
                            <Text style={{ color: primitives.yellow300, fontWeight: '700' }}>{doc.valid_thru_date || '—'}</Text>
                          </Text>
                          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                            Issued by: <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{doc.issued_by || '—'}</Text>
                          </Text>
                        </>
                      ) : isPersonalId ? (
                        <>
                          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                            ID no.: <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{doc.document_number || '—'}</Text> • Personal ID:{' '}
                            <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{doc.personal_id_number || '—'}</Text>
                          </Text>
                          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                            Address: <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{doc.address || '—'}</Text>
                          </Text>
                          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                            Valid thru: <Text style={{ color: primitives.yellow300, fontWeight: '700' }}>{doc.valid_thru_date || '—'}</Text>
                          </Text>
                        </>
                      ) : (
                        <>
                          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                            Number: <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{doc.document_number || '—'}</Text>
                          </Text>
                          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                            Issued by: <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{doc.issued_by || '—'}</Text>
                          </Text>
                          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                            Valid thru: <Text style={{ color: primitives.yellow300, fontWeight: '700' }}>{doc.valid_thru_date || '—'}</Text>
                          </Text>
                        </>
                      )}
                    </View>

                    {/* Export / Share single document button */}
                    <TouchableOpacity
                      activeOpacity={0.85}
                      disabled={exportingKey !== null}
                      onPress={() => void handleExportDocuments([doc], docType)}
                      style={[
                        styles.shareSingleBtn,
                        {
                          backgroundColor: primitives.cyan900,
                          borderColor: 'rgba(70, 187, 202, 0.55)',
                        },
                      ]}
                    >
                      <Share2 size={14} color={primitives.cyan300} />
                      <Text style={{ color: primitives.cyan300, fontSize: 12, fontWeight: '700' }}>
                        {exportingKey === docType
                          ? 'Generating PDF...'
                          : `Share / export ${DOCUMENT_TYPE_LABELS[docType]} (PDF)`}
                      </Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            );
          })
        )}

        {/* Backend Share Audit Log */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700' }}>
            Export &amp; share audit log ({shareLogs.length})
          </Text>
          {shareLogs.length === 0 ? (
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>
              No exports recorded yet. Every PDF export or share will be logged here.
            </Text>
          ) : (
            shareLogs.slice(0, 8).map((log) => {
              const actor = log.shared_by
                ? `${log.shared_by.first_name} ${log.shared_by.last_name}`.trim()
                : 'Authorized user';
              const docsList = log.document_types
                .map((t) => DOCUMENT_TYPE_LABELS[t] ?? t)
                .join(', ');
              const when = new Date(log.created_at).toLocaleString([], {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              });
              return (
                <View
                  key={log.id}
                  style={[styles.logRow, { borderTopColor: colors.borderSubtle }]}
                >
                  <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700' }}>
                    {actor} exported {docsList}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    {when} • {log.export_format.toUpperCase()}
                  </Text>
                </View>
              );
            })
          )}
        </View>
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
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: 4,
    paddingBottom: 48,
    gap: 14,
  },
  titleActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  h1: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  exportAllPill: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: radii.full,
  },
  privacyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  docHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  miniActionPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  thumbRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cardThumb: {
    width: 110,
    height: 74,
    borderRadius: 10,
    backgroundColor: primitives.neutral950,
  },
  metaGrid: {
    gap: 4,
  },
  shareSingleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 40,
    borderRadius: radii.md,
    borderWidth: 1,
    marginTop: 2,
  },
  logRow: {
    borderTopWidth: 1,
    paddingTop: 8,
    gap: 2,
  },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: '700' },
  input: {
    minHeight: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  dateInputRow: {
    minHeight: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  photoRow: {
    flexDirection: 'row',
    gap: 12,
  },
  photoBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  photoPickBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: radii.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  photoPreviewWrap: {
    position: 'relative',
    borderRadius: 12,
    overflow: 'hidden',
  },
  photoPreview: {
    width: '100%',
    height: 110,
    backgroundColor: primitives.neutral950,
  },
  removePhotoBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(22, 20, 33, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emeraldCta: {
    minHeight: 48,
    borderRadius: radii.md,
    backgroundColor: primitives.emerald500,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emeraldCtaText: {
    color: primitives.neutral950,
    fontSize: 15,
    fontWeight: '800',
  },
  deleteDocBtn: {
    minHeight: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
