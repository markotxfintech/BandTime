import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Camera,
  Check,
  FileVideo,
  FolderOpen,
  Image as ImageIcon,
  Search,
  Upload,
  X,
} from 'lucide-react-native';
import { BandFileIcon, BandSongIcon } from '@/components/BandTimeIcons';
import { useI18n, useTheme } from '@/providers/AppProviders';
import { Button } from '@/components/Button';
import {
  buildIncrementalFileName,
  classifyBandFile,
  FILE_CATEGORY_META,
  findDuplicateBandFile,
  formatFileDate,
  formatFileSize,
} from '@/lib/files';
import {
  pickFromCamera,
  pickFromFilesApp,
  pickFromPhotoLibrary,
  type PickedLocalFile,
} from '@/lib/pickBandFile';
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

export interface FilePickerUploadResolution {
  picked: PickedLocalFile;
  finalName: string;
  replaceExistingFile: BandFile | null;
  version: number;
}

export interface FilePickerModalProps {
  visible: boolean;
  files: BandFile[];
  allBandFiles?: BandFile[];
  selectedFileIds: string[];
  uploading?: boolean;
  canUploadFromPhone?: boolean;
  onToggleFile: (fileId: string) => void;
  onUploadResolved?: (resolution: FilePickerUploadResolution) => void;
  onClose: () => void;
}

export function FilePickerModal({
  visible,
  files,
  allBandFiles,
  selectedFileIds,
  uploading = false,
  canUploadFromPhone = false,
  onToggleFile,
  onUploadResolved,
  onClose,
}: FilePickerModalProps) {
  const { colors } = useTheme();
  const { tr } = useI18n();
  const [activeFilter, setActiveFilter] = useState<FilterCategory>('all');
  const [query, setQuery] = useState('');
  const [sourceSheetOpen, setSourceSheetOpen] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [duplicatePrompt, setDuplicatePrompt] = useState<{
    picked: PickedLocalFile;
    existing: BandFile;
    nextName: string;
    nextVersion: number;
  } | null>(null);

  const counts = useMemo(() => {
    const map: Record<FilterCategory, number> = {
      all: files.length,
      document: 0,
      photo: 0,
      audio: 0,
      video: 0,
    };
    for (const f of files) {
      map[f.file_category] += 1;
    }
    return map;
  }, [files]);

  const visibleFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter((f) => {
      if (activeFilter !== 'all' && f.file_category !== activeFilter) return false;
      if (q && !f.name.toLowerCase().includes(q) && !f.file_extension.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [files, activeFilter, query]);

  const handlePicked = (picked: PickedLocalFile | null) => {
    if (!picked || !onUploadResolved) return;
    setInlineError(null);

    const classified = classifyBandFile(picked.name, picked.mimeType);
    if (!classified) {
      setInlineError(
        'Unsupported file type. Allowed: Document (PDF, DOCX), Photo (JPEG, PNG, HEIC), Audio (MP3, WAV, FLAC), Video (MPEG, MP4, MOV).'
      );
      return;
    }

    const pool = allBandFiles ?? files;
    const duplicate = findDuplicateBandFile(pool, picked.name);
    if (!duplicate) {
      onUploadResolved({
        picked,
        finalName: picked.name.trim(),
        replaceExistingFile: null,
        version: 1,
      });
      return;
    }

    const activeNames = pool
      .filter((f) => f.approval_status !== 'rejected')
      .map((f) => f.name);
    const next = buildIncrementalFileName(picked.name, activeNames);
    setDuplicatePrompt({
      picked,
      existing: duplicate,
      nextName: next.name,
      nextVersion: next.version,
    });
  };

  const handlePickFromFiles = async () => {
    setSourceSheetOpen(false);
    try {
      const picked = await pickFromFilesApp();
      handlePicked(picked);
    } catch (err) {
      setInlineError(err instanceof Error ? err.message : 'Could not open Files');
    }
  };

  const handlePickFromPhotos = async () => {
    setSourceSheetOpen(false);
    try {
      const picked = await pickFromPhotoLibrary();
      handlePicked(picked);
    } catch (err) {
      setInlineError(err instanceof Error ? err.message : 'Could not open Photo Library');
    }
  };

  const handlePickFromCamera = async () => {
    setSourceSheetOpen(false);
    try {
      const picked = await pickFromCamera();
      handlePicked(picked);
    } catch (err) {
      setInlineError(err instanceof Error ? err.message : 'Could not open Camera');
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
        {/* Top bar */}
        <View style={[styles.topBar, { borderBottomColor: colors.borderSubtle }]}>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
              ← {tr('Back', 'Nazad')}
            </Text>
          </Pressable>

          <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '800' }}>
            {tr('Attach files', 'Priloži fajlove')}
          </Text>

          {canUploadFromPhone && onUploadResolved ? (
            <Pressable
              onPress={() => {
                setInlineError(null);
                setSourceSheetOpen(true);
              }}
              disabled={uploading}
              style={[
                styles.uploadBtn,
                {
                  backgroundColor: colors.brandSecondarySubtle,
                  opacity: uploading ? 0.6 : 1,
                },
              ]}
            >
              {uploading ? (
                <ActivityIndicator size="small" color={primitives.cyan300} />
              ) : (
                <>
                  <Upload size={12} color={primitives.cyan300} />
                  <Text style={{ color: primitives.cyan300, fontSize: 12, fontWeight: '700' }}>
                    From phone
                  </Text>
                </>
              )}
            </Pressable>
          ) : (
            <View style={{ width: 64 }} />
          )}
        </View>

        {/* Inline error banner (stays visible inside the full-screen modal) */}
        {inlineError ? (
          <View
            style={[
              styles.errorBanner,
              {
                backgroundColor: 'rgba(69, 26, 40, 0.85)',
                borderColor: primitives.coral500,
              },
            ]}
          >
            <Text style={{ color: primitives.coral400, fontSize: 12, flex: 1 }}>
              {inlineError}
            </Text>
            <Pressable onPress={() => setInlineError(null)} hitSlop={8}>
              <X size={14} color={primitives.coral400} />
            </Pressable>
          </View>
        ) : null}

        {/* Search + Category filter */}
        <View style={styles.controlsWrap}>
          <View
            style={[
              styles.searchRow,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
            ]}
          >
            <Search size={15} color={colors.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search band files..."
              placeholderTextColor={colors.textMuted}
              style={[styles.searchInput, { color: colors.textPrimary }]}
            />
          </View>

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
        </View>

        {/* File Database List */}
        <ScrollView contentContainerStyle={styles.listContent}>
          {visibleFiles.length === 0 ? (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>
                {files.length === 0 ? 'No files in band database yet' : 'No matching files'}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: 'center' }}>
                {canUploadFromPhone
                  ? 'Tap "From phone" above to upload PDF, DOCX, Photo, Audio, or Video directly.'
                  : 'Ask a band admin to upload files to File Management.'}
              </Text>
            </View>
          ) : (
            visibleFiles.map((file) => {
              const checked = selectedFileIds.includes(file.id);
              const sizeStr = formatFileSize(file.file_size_bytes);
              return (
                <Pressable
                  key={file.id}
                  onPress={() => onToggleFile(file.id)}
                  style={[
                    styles.fileRow,
                    {
                      backgroundColor: colors.bgSurface,
                      borderColor: checked ? colors.brandPrimary : colors.borderSubtle,
                    },
                  ]}
                >
                  <View
                    style={[styles.iconBox, { backgroundColor: categoryBg(file.file_category) }]}
                  >
                    <CategoryIcon category={file.file_category} />
                  </View>

                  <View style={{ flex: 1, gap: 2 }}>
                    <Text
                      style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}
                      numberOfLines={1}
                    >
                      {file.name}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }} numberOfLines={1}>
                      {FILE_CATEGORY_META[file.file_category].label} • {file.file_extension}
                      {sizeStr ? ` • ${sizeStr}` : ''} • Added {formatFileDate(file.created_at)}
                    </Text>
                  </View>

                  <View
                    style={[
                      styles.checkbox,
                      {
                        backgroundColor: checked ? colors.brandPrimary : 'transparent',
                        borderColor: checked ? colors.brandPrimary : colors.borderDefault,
                      },
                    ]}
                  >
                    {checked ? <Check size={14} color={primitives.white} strokeWidth={3} /> : null}
                  </View>
                </Pressable>
              );
            })
          )}
        </ScrollView>

        {/* Bottom sticky Done bar */}
        <View
          style={[
            styles.footerBar,
            { backgroundColor: colors.bgCanvas, borderTopColor: colors.borderSubtle },
          ]}
        >
          <Button
            label={
              selectedFileIds.length > 0
                ? `Done (${selectedFileIds.length} attached)`
                : 'Done'
            }
            variant="gradient"
            onPress={onClose}
          />
        </View>

        {/* In-modal "From phone" source sheet — renders ON TOP of Attach files screen */}
        {sourceSheetOpen ? (
          <View style={styles.overlayBackdrop}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setSourceSheetOpen(false)}
            />
            <View
              style={[
                styles.sheetCard,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
              ]}
            >
              <View style={styles.sheetHeader}>
                <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
                  Add file from phone
                </Text>
                <Pressable onPress={() => setSourceSheetOpen(false)} hitSlop={10}>
                  <X size={20} color={colors.textMuted} />
                </Pressable>
              </View>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                The file will be saved to this band's File Management library and attached to this
                event.
              </Text>

              <Pressable
                onPress={() => void handlePickFromFiles()}
                style={[
                  styles.sourceOption,
                  { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: primitives.cyan900 }]}>
                  <FolderOpen size={18} color={primitives.cyan300} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                    Browse Files
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    PDF, DOCX, MP3, WAV, FLAC, MPEG, MOV
                  </Text>
                </View>
              </Pressable>

              <Pressable
                onPress={() => void handlePickFromPhotos()}
                style={[
                  styles.sourceOption,
                  { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: primitives.magenta900 }]}>
                  <ImageIcon size={18} color={primitives.magenta300} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                    Photo / Video Library
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    JPEG, PNG, HEIC, MOV, MP4
                  </Text>
                </View>
              </Pressable>

              <Pressable
                onPress={handlePickFromCamera}
                style={[
                  styles.sourceOption,
                  { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle },
                ]}
              >
                <View style={[styles.iconBox, { backgroundColor: primitives.cyan900 }]}>
                  <Camera size={18} color={primitives.cyan300} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.textPrimary, fontSize: 14, fontWeight: '700' }}>
                    Take photo (Camera)
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    Capture stage plot, gear, or document photo
                  </Text>
                </View>
              </Pressable>

              <Button label="Cancel" variant="ghost" onPress={() => setSourceSheetOpen(false)} />
            </View>
          </View>
        ) : null}

        {/* In-modal Duplicate Filename prompt — renders ON TOP of Attach files screen */}
        {duplicatePrompt ? (
          <View style={[styles.overlayBackdrop, { justifyContent: 'center', padding: spacing.lg }]}>
            <View
              style={[
                styles.dialogCard,
                { backgroundColor: colors.bgSurface, borderColor: colors.borderDefault },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
                File already exists
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
                "{duplicatePrompt.existing.name}" is already in this band's files. Do you want to
                replace the original or save a new version as "{duplicatePrompt.nextName}"?
              </Text>

              <View style={{ gap: 8, marginTop: 6 }}>
                <Button
                  label={`Save as ${duplicatePrompt.nextName}`}
                  variant="gradient"
                  onPress={() => {
                    const p = duplicatePrompt;
                    setDuplicatePrompt(null);
                    onUploadResolved?.({
                      picked: p.picked,
                      finalName: p.nextName,
                      replaceExistingFile: null,
                      version: p.nextVersion,
                    });
                  }}
                />
                <Button
                  label="Replace original"
                  variant="danger"
                  onPress={() => {
                    const p = duplicatePrompt;
                    setDuplicatePrompt(null);
                    onUploadResolved?.({
                      picked: p.picked,
                      finalName: p.existing.name,
                      replaceExistingFile: p.existing,
                      version: (p.existing.version || 1) + 1,
                    });
                  }}
                />
                <Button label="Cancel" variant="ghost" onPress={() => setDuplicatePrompt(null)} />
              </View>
            </View>
          </View>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: spacing.lg,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  controlsWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  listContent: {
    padding: spacing.lg,
    gap: 10,
    paddingBottom: 32,
  },
  emptyCard: {
    padding: spacing.xl,
    borderRadius: radii.xl,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 13,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerBar: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  overlayBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(10, 9, 18, 0.72)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.xl,
    paddingBottom: 34,
    gap: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sourceOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  dialogCard: {
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.xl,
    gap: 10,
  },
});
