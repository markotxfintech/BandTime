import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  FileVideo,
  Image as ImageIcon,
  Plus,
  Share2,
  X,
} from 'lucide-react-native';
import { BandFileIcon, BandSongIcon } from '@/components/BandTimeIcons';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { SwipeRightDeleteRow } from '@/components/SwipeRightDeleteRow';
import { Button } from '@/components/Button';
import {
  deleteBandFile,
  fetchBandFiles,
  renameBandFile,
  reviewBandFile,
  setBandMemberFileUploadsAllowed,
  shareBandFile,
  uploadBandFile,
} from '@/api/files';
import {
  FILE_CATEGORY_META,
  findDuplicateBandFile,
  formatFileDate,
  formatFileSize,
} from '@/lib/files';
import {
  pickFromFilesApp,
  pickFromPhotoLibrary,
  resolveUploadWithDuplicateCheck,
  type PickedLocalFile,
} from '@/lib/pickBandFile';
import { queryKeys } from '@/lib/queryKeys';
import { primitives, radii, spacing } from '@/theme/tokens';
import type { BandFile, BandFileCategory } from '@/types/database';

type FilterCategory = 'all' | BandFileCategory;

const FILTER_TABS: ReadonlyArray<{ id: FilterCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'document', label: 'Document' },
  { id: 'photo', label: 'Photo' },
  { id: 'audio', label: 'Audio' },
  { id: 'video', label: 'Video' },
];

function CategoryIcon({ category }: { category: BandFileCategory }) {
  switch (category) {
    case 'document':
      return <BandFileIcon size={20} color={primitives.yellow500} />;
    case 'photo':
      return <ImageIcon size={18} color={primitives.magenta300} />;
    case 'audio':
      return <BandSongIcon size={20} color={primitives.cyan300} />;
    case 'video':
      return <FileVideo size={18} color={primitives.violet300} />;
  }
}

function categoryBg(category: BandFileCategory): string {
  switch (category) {
    case 'document':
      return primitives.yellow900;
    case 'photo':
      return primitives.magenta900;
    case 'audio':
      return primitives.cyan900;
    case 'video':
      return primitives.violet900;
  }
}

export default function FileManagementScreen() {
  const { colors } = useTheme();
  const { tr } = useI18n();
  const { user, activeBand, activeBandId } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();

  const isAdmin = activeBand?.role === 'owner' || activeBand?.role === 'admin';
  const memberUploadsAllowed = Boolean(activeBand?.band.allow_member_file_uploads);
  const canUpload = isAdmin || memberUploadsAllowed;

  const [activeFilter, setActiveFilter] = useState<FilterCategory>('all');
  const [editingFile, setEditingFile] = useState<BandFile | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [sharingId, setSharingId] = useState<string | null>(null);

  const { data: files = [], isLoading } = useQuery({
    queryKey:
      user && activeBandId ? queryKeys.bandFiles(user.id, activeBandId) : ['anon', 'files'],
    queryFn: () => fetchBandFiles(activeBandId!),
    enabled: Boolean(user && activeBandId),
  });

  const invalidateFiles = () => {
    if (user && activeBandId) {
      queryClient.invalidateQueries({ queryKey: queryKeys.bandFiles(user.id, activeBandId) });
    }
  };

  const toggleMemberUploadsMutation = useMutation({
    mutationFn: (allowed: boolean) => setBandMemberFileUploadsAllowed(activeBandId!, allowed),
    onSuccess: () => {
      if (user) {
        queryClient.invalidateQueries({ queryKey: queryKeys.bands(user.id) });
      }
    },
    onError: (err: Error) => Alert.alert('Could not update permission', err.message),
  });

  const uploadMutation = useMutation({
    mutationFn: (args: {
      picked: PickedLocalFile;
      finalName: string;
      replaceExistingFile: BandFile | null;
      version: number;
    }) =>
      uploadBandFile({
        bandId: activeBandId!,
        uploadedBy: user!.id,
        uri: args.picked.uri,
        name: args.finalName,
        mimeType: args.picked.mimeType,
        sizeBytes: args.picked.sizeBytes,
        isAdmin,
        replaceExistingFile: args.replaceExistingFile,
        version: args.version,
      }),
    onSuccess: (saved) => {
      invalidateFiles();
      if (!isAdmin) {
        Alert.alert(
          'Submitted for approval',
          `"${saved.name}" was uploaded and is waiting for an Owner or Admin to approve it.`
        );
      }
    },
    onError: (err: Error) => Alert.alert('Upload failed', err.message),
  });

  const renameMutation = useMutation({
    mutationFn: ({ fileId, newName }: { fileId: string; newName: string }) =>
      renameBandFile(fileId, newName),
    onSuccess: () => {
      invalidateFiles();
      setEditingFile(null);
    },
    onError: (err: Error) => Alert.alert('Could not rename file', err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (file: BandFile) => deleteBandFile(file),
    onSuccess: () => invalidateFiles(),
    onError: (err: Error) => Alert.alert('Could not delete file', err.message),
  });

  const reviewMutation = useMutation({
    mutationFn: ({ fileId, decision }: { fileId: string; decision: 'approved' | 'rejected' }) =>
      reviewBandFile(fileId, decision, user!.id),
    onSuccess: () => invalidateFiles(),
    onError: (err: Error) => Alert.alert('Could not review file', err.message),
  });

  const handlePickedFile = (picked: PickedLocalFile | null) => {
    if (!picked) return;
    resolveUploadWithDuplicateCheck({
      picked,
      existingFiles: files,
      isAdmin,
      onProceed: ({ finalName, replaceExistingFile, version }) => {
        uploadMutation.mutate({ picked, finalName, replaceExistingFile, version });
      },
    });
  };

  const handleAddFilePress = () => {
    if (!canUpload) {
      Alert.alert(
        'Uploads restricted',
        'Only band Owners and Admins can upload files unless member uploads are enabled.'
      );
      return;
    }
    Alert.alert(
      'Add file',
      'Choose where to pick your file from (PDF, DOCX, JPEG, PNG, HEIC, MP3, WAV, FLAC, MPEG, MOV):',
      [
        {
          text: 'Browse Files (PDF, DOCX, Audio, Video)',
          onPress: () => {
            void pickFromFilesApp().then(handlePickedFile).catch((err: Error) =>
              Alert.alert('Could not open Files', err.message)
            );
          },
        },
        {
          text: 'Photo / Video Library',
          onPress: () => {
            void pickFromPhotoLibrary().then(handlePickedFile).catch((err: Error) =>
              Alert.alert('Could not open Photo Library', err.message)
            );
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  };

  const handleShare = async (file: BandFile) => {
    setSharingId(file.id);
    try {
      await shareBandFile(file);
    } catch (err) {
      Alert.alert('Export failed', err instanceof Error ? err.message : 'Could not share file');
    } finally {
      setSharingId(null);
    }
  };

  const openEditModal = (file: BandFile) => {
    setEditingFile(file);
    setRenameDraft(file.name);
  };

  const handleSaveRename = () => {
    if (!editingFile) return;
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      Alert.alert('Name required', 'Enter a file name.');
      return;
    }
    const dup = findDuplicateBandFile(
      files.filter((f) => f.id !== editingFile.id),
      trimmed
    );
    if (dup) {
      Alert.alert('Duplicate name', `Another file named "${dup.name}" already exists in this band.`);
      return;
    }
    renameMutation.mutate({ fileId: editingFile.id, newName: trimmed });
  };

  const confirmDelete = (file: BandFile) => {
    Alert.alert('Delete file', `Delete "${file.name}" from ${activeBand?.band.name ?? 'this band'}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteMutation.mutate(file) },
    ]);
  };

  const pendingFiles = useMemo(
    () => files.filter((f) => f.approval_status === 'pending'),
    [files]
  );

  const approvedFiles = useMemo(
    () => files.filter((f) => f.approval_status === 'approved'),
    [files]
  );

  const filteredFiles = useMemo(() => {
    if (activeFilter === 'all') return approvedFiles;
    return approvedFiles.filter((f) => f.file_category === activeFilter);
  }, [approvedFiles, activeFilter]);

  const counts = useMemo(() => {
    const map: Record<FilterCategory, number> = {
      all: approvedFiles.length,
      document: 0,
      photo: 0,
      audio: 0,
      video: 0,
    };
    for (const f of approvedFiles) {
      map[f.file_category] += 1;
    }
    return map;
  }, [approvedFiles]);

  if (!activeBand) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        <View style={{ padding: spacing.lg, gap: 12 }}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
              ← {tr('Back', 'Nazad')}
            </Text>
          </Pressable>
          <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '700' }}>
            {tr('Select a band first', 'Prvo izaberi bend')}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Top bar */}
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
              ← {tr('Back', 'Nazad')}
            </Text>
          </Pressable>

          {canUpload ? (
            <Pressable
              onPress={handleAddFilePress}
              disabled={uploadMutation.isPending}
              style={[
                styles.addBtn,
                { backgroundColor: colors.brandPrimary, opacity: uploadMutation.isPending ? 0.6 : 1 },
              ]}
            >
              {uploadMutation.isPending ? (
                <ActivityIndicator size="small" color={primitives.white} />
              ) : (
                <>
                  <Plus size={14} color={primitives.white} strokeWidth={3} />
                  <Text style={{ color: primitives.white, fontSize: 12, fontWeight: '700' }}>
                    {tr('Add file', 'Dodaj fajl')}
                  </Text>
                </>
              )}
            </Pressable>
          ) : null}
        </View>

        <View style={{ gap: 4 }}>
          <Text style={[styles.h1, { color: colors.textPrimary }]}>{tr('File Management', 'Upravljanje fajlovima')}</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            {activeBand.band.name} • {tr('Swipe right to edit/share, swipe left to delete', 'Prevuci udesno za izmenu/deljenje, ulevo za brisanje')}
          </Text>
        </View>

        {/* Admin/Owner permission control */}
        {isAdmin ? (
          <View
            style={[
              styles.permissionCard,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
                {tr('Allow members to upload files', 'Dozvoli članovima otpremanje fajlova')}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                {tr(
                  'Member uploads appear below for Owner/Admin approval before joining the library.',
                  'Fajlovi članova čekaju odobrenje vlasnika/admina pre ulaska u biblioteku.'
                )}
              </Text>
            </View>
            <Switch
              value={memberUploadsAllowed}
              onValueChange={(val) => toggleMemberUploadsMutation.mutate(val)}
              trackColor={{ false: colors.bgInteractive, true: colors.brandPrimary }}
              thumbColor={primitives.white}
            />
          </View>
        ) : null}

        {/* Pending Approval Queue (Admin/Owner reviews; uploader sees their own pending items) */}
        {pendingFiles.length > 0 ? (
          <View
            style={[
              styles.pendingCard,
              {
                backgroundColor: 'rgba(64, 48, 24, 0.45)',
                borderColor: 'rgba(255, 176, 32, 0.45)',
              },
            ]}
          >
            <Text style={{ color: primitives.amber400, fontSize: 12, fontWeight: '800' }}>
              Pending admin approval ({pendingFiles.length})
            </Text>
            {pendingFiles.map((f) => (
              <View
                key={f.id}
                style={[
                  styles.pendingRow,
                  { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: categoryBg(f.file_category) }]}>
                  <CategoryIcon category={f.file_category} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text
                    style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}
                    numberOfLines={1}
                  >
                    {f.name}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    {FILE_CATEGORY_META[f.file_category].label} • {f.file_extension} •{' '}
                    {formatFileDate(f.created_at)}
                  </Text>
                </View>
                {isAdmin ? (
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    <Pressable
                      onPress={() => reviewMutation.mutate({ fileId: f.id, decision: 'approved' })}
                      style={[styles.reviewBtn, { backgroundColor: primitives.emerald900 }]}
                    >
                      <Check size={14} color={primitives.emerald400} />
                    </Pressable>
                    <Pressable
                      onPress={() => reviewMutation.mutate({ fileId: f.id, decision: 'rejected' })}
                      style={[styles.reviewBtn, { backgroundColor: primitives.coral900 }]}
                    >
                      <X size={14} color={primitives.coral400} />
                    </Pressable>
                  </View>
                ) : (
                  <Text style={{ color: primitives.amber400, fontSize: 11, fontWeight: '700' }}>
                    Pending
                  </Text>
                )}
              </View>
            ))}
          </View>
        ) : null}

        {/* 4 Category Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
        >
          {FILTER_TABS.map((tab) => {
            const active = activeFilter === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setActiveFilter(tab.id)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.brandPrimarySubtle : colors.bgSurface,
                    borderColor: active ? colors.brandPrimary : colors.borderSubtle,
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
                  {tab.label} ({counts[tab.id]})
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* File List */}
        {isLoading ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <ActivityIndicator color={colors.brandPrimary} />
          </View>
        ) : filteredFiles.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
              No files yet
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: 'center' }}>
              Supported: Document (PDF, DOCX), Photo (JPEG, PNG, HEIC), Audio (MP3, WAV, FLAC), and
              Video (MPEG, MP4, MOV).
            </Text>
            {canUpload ? (
              <Button label="+ Add your first file" variant="gradient" onPress={handleAddFilePress} />
            ) : null}
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {filteredFiles.map((file) => {
              const sizeStr = formatFileSize(file.file_size_bytes);
              const metaLine = `${FILE_CATEGORY_META[file.file_category].label} • ${file.file_extension}${sizeStr ? ` • ${sizeStr}` : ''}`;

              const rowContent = (
                <Pressable
                  onPress={() => (isAdmin ? openEditModal(file) : void handleShare(file))}
                  style={[
                    styles.fileRow,
                    { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
                  ]}
                >
                  <View
                    style={[styles.iconBox, { backgroundColor: categoryBg(file.file_category) }]}
                  >
                    <CategoryIcon category={file.file_category} />
                  </View>

                  <View style={{ flex: 1, gap: 3 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text
                        style={{
                          color: colors.textPrimary,
                          fontSize: 14,
                          fontWeight: '700',
                          flexShrink: 1,
                        }}
                        numberOfLines={1}
                      >
                        {file.name}
                      </Text>
                      {file.version > 1 ? (
                        <View
                          style={[
                            styles.versionPill,
                            { backgroundColor: colors.brandSecondarySubtle },
                          ]}
                        >
                          <Text
                            style={{
                              color: primitives.cyan300,
                              fontSize: 10,
                              fontWeight: '800',
                            }}
                          >
                            v{file.version}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }} numberOfLines={1}>
                      {metaLine} • Added {formatFileDate(file.created_at)}
                    </Text>
                  </View>

                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      void handleShare(file);
                    }}
                    hitSlop={8}
                    style={[styles.shareIconBtn, { backgroundColor: colors.bgElevated }]}
                  >
                    {sharingId === file.id ? (
                      <ActivityIndicator size="small" color={colors.brandSecondary} />
                    ) : (
                      <Share2 size={15} color={colors.brandSecondary} />
                    )}
                  </Pressable>
                </Pressable>
              );

              if (!isAdmin) {
                return <View key={file.id}>{rowContent}</View>;
              }

              return (
                <SwipeRightDeleteRow
                  key={file.id}
                  onEdit={() => openEditModal(file)}
                  onDelete={() => confirmDelete(file)}
                >
                  {rowContent}
                </SwipeRightDeleteRow>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Edit File Modal: Rename + Export / Share */}
      <Modal
        visible={Boolean(editingFile)}
        transparent
        animationType="slide"
        onRequestClose={() => setEditingFile(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.modalCard,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
            ]}
          >
            <View style={styles.modalHeader}>
              <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
                Edit file
              </Text>
              <Pressable onPress={() => setEditingFile(null)} hitSlop={10}>
                <X size={20} color={colors.textMuted} />
              </Pressable>
            </View>

            {editingFile ? (
              <>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  {FILE_CATEGORY_META[editingFile.file_category].label} •{' '}
                  {editingFile.file_extension} • Added {formatFileDate(editingFile.created_at)}
                </Text>

                <View style={{ gap: 6 }}>
                  <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                    File name
                  </Text>
                  <TextInput
                    value={renameDraft}
                    onChangeText={setRenameDraft}
                    autoFocus
                    placeholder="Enter file name"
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
                </View>

                <View style={{ gap: 10, marginTop: 4 }}>
                  <Button
                    label="Save name"
                    variant="gradient"
                    loading={renameMutation.isPending}
                    onPress={handleSaveRename}
                  />
                  <Button
                    label={sharingId === editingFile.id ? 'Preparing export...' : 'Export / Share file'}
                    variant="secondary"
                    loading={sharingId === editingFile.id}
                    onPress={() => void handleShare(editingFile)}
                  />
                </View>
              </>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 48, gap: spacing.md },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  h1: { fontSize: 24, fontWeight: '800', letterSpacing: -0.3 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
  permissionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  pendingCard: {
    padding: 12,
    borderRadius: radii.lg,
    borderWidth: 1,
    gap: 8,
  },
  pendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  reviewBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  emptyCard: {
    padding: spacing.xl,
    borderRadius: radii.xl,
    borderWidth: 1,
    alignItems: 'center',
    gap: 12,
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  versionPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  shareIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 9, 18, 0.72)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.xl,
    paddingBottom: 34,
    gap: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  input: {
    minHeight: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
});
