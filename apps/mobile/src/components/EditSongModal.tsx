import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { X } from 'lucide-react-native';
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView';
import { ModalBackdrop, modalSurfaceColors } from '@/components/ModalBackdrop';
import { updateBandSong } from '@/api/phase4';
import { useTheme } from '@/providers/AppProviders';
import { DUPLICATE_NAME_MESSAGE, hasDuplicateName } from '@/lib/validation';
import { primitives, radii } from '@/theme/tokens';
import type { Song, SongReferenceLink } from '@/types/database';

function parseDurationInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes(':')) {
    const [mStr, sStr] = trimmed.split(':');
    const m = parseInt(mStr ?? '0', 10);
    const s = parseInt(sStr ?? '0', 10);
    if (Number.isFinite(m) && Number.isFinite(s) && m >= 0 && s >= 0) {
      return m * 60 + s;
    }
    return null;
  }
  const mins = Number(trimmed);
  return Number.isFinite(mins) && mins > 0 ? Math.round(mins * 60) : null;
}

interface EditSongModalProps {
  song: Song | null;
  existingSongs?: Array<{ id: string; title: string }>;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Shared Edit Song Modal used in both Song Library and Setlist Builder.
 */
export function EditSongModal({ song, existingSongs, onClose, onSaved }: EditSongModalProps) {
  const { colors } = useTheme();

  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [musicalKey, setMusicalKey] = useState('');
  const [version, setVersion] = useState('');
  const [duration, setDuration] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (song) {
      setTitle(song.title);
      setAuthor(song.artist ?? '');
      setMusicalKey(song.musical_key ?? '');
      setVersion(song.version_arrangement ?? '');
      if (song.duration_seconds) {
        const m = Math.floor(song.duration_seconds / 60);
        const s = song.duration_seconds % 60;
        setDuration(`${m}:${String(s).padStart(2, '0')}`);
      } else {
        setDuration('');
      }
      setLinkUrl(song.reference_links?.[0]?.url ?? '');
      setFormError(null);
    }
  }, [song]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!song) throw new Error('No song selected');
      if (!title.trim()) throw new Error('Song name is required');
      if (
        existingSongs &&
        hasDuplicateName(
          title,
          existingSongs.map((s) => ({ id: s.id, name: s.title })),
          song.id
        )
      ) {
        throw new Error(DUPLICATE_NAME_MESSAGE);
      }
      const links: SongReferenceLink[] = [];
      if (linkUrl.trim()) {
        const lower = linkUrl.toLowerCase();
        const platform: SongReferenceLink['platform'] = lower.includes('spotify')
          ? 'spotify'
          : lower.includes('tidal')
          ? 'tidal'
          : lower.includes('youtu')
          ? 'youtube'
          : 'other';
        links.push({ platform, url: linkUrl.trim() });
      }
      return updateBandSong(song.id, {
        title,
        artist: author,
        musicalKey,
        versionArrangement: version,
        durationSeconds: parseDurationInput(duration),
        referenceLinks: links,
      });
    },
    onSuccess: () => {
      setFormError(null);
      onSaved();
      onClose();
    },
    onError: (err: Error) => setFormError(err.message),
  });

  return (
    <Modal
      visible={song !== null}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <ModalBackdrop align="bottom" onPress={onClose}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ width: '100%' }}
        >
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: modalSurfaceColors.background,
                borderColor: modalSurfaceColors.border,
              },
            ]}
          >
          <View style={styles.headerRow}>
            <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '800' }}>
              Edit song
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <X size={20} color={colors.textMuted} />
            </Pressable>
          </View>

          <KeyboardAwareScrollView contentContainerStyle={{ gap: 12 }}>
            {formError ? (
              <View
                style={{
                  backgroundColor: 'rgba(255, 86, 86, 0.14)',
                  borderColor: primitives.coral500,
                  borderWidth: 1,
                  borderRadius: radii.md,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                }}
              >
                <Text style={{ color: primitives.coral400, fontSize: 13, fontWeight: '600' }}>
                  {formError}
                </Text>
              </View>
            ) : null}
            <View style={{ gap: 5 }}>
              <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                Song name*
              </Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Song title"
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

            <View style={styles.row}>
              <View style={{ flex: 1.4, gap: 5 }}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Author / artist
                </Text>
                <TextInput
                  value={author}
                  onChangeText={setAuthor}
                  placeholder="Artist"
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
              <View style={{ flex: 0.9, gap: 5 }}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Key
                </Text>
                <TextInput
                  value={musicalKey}
                  onChangeText={setMusicalKey}
                  placeholder="Eb minor"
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
            </View>

            <View style={styles.row}>
              <View style={{ flex: 1.4, gap: 5 }}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Version / arrangement
                </Text>
                <TextInput
                  value={version}
                  onChangeText={setVersion}
                  placeholder="e.g. Live from Sesame Street"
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
              <View style={{ flex: 0.9, gap: 5 }}>
                <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Duration
                </Text>
                <TextInput
                  value={duration}
                  onChangeText={setDuration}
                  placeholder="4:30"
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
            </View>

            <View style={{ gap: 5 }}>
              <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '700' }}>
                Reference link (Spotify / Tidal / YouTube)
              </Text>
              <TextInput
                value={linkUrl}
                onChangeText={setLinkUrl}
                autoCapitalize="none"
                placeholder="https://..."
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

            <Pressable
              onPress={() => mutation.mutate()}
              disabled={mutation.isPending}
              style={[styles.saveBtn, mutation.isPending && { opacity: 0.7 }]}
            >
              <Text style={styles.saveBtnText}>
                {mutation.isPending ? 'Saving...' : 'Save song changes'}
              </Text>
            </Pressable>
          </KeyboardAwareScrollView>
          </View>
        </KeyboardAvoidingView>
      </ModalBackdrop>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 8, 23, 0.78)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    padding: 20,
    gap: 14,
    maxHeight: '84%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  row: { flexDirection: 'row', gap: 10 },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  saveBtn: {
    backgroundColor: primitives.emerald500,
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  saveBtnText: {
    color: primitives.neutral950,
    fontSize: 15,
    fontWeight: '800',
  },
});
