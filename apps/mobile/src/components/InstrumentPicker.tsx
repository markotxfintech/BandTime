import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ChevronDown, Plus, X } from 'lucide-react-native';
import { useTheme } from '@/providers/AppProviders';
import { ModalBackdrop, modalSurfaceColors } from '@/components/ModalBackdrop';
import { PRESET_INSTRUMENTS, type InstrumentEntry } from '@/lib/validation';
import { radii, spacing } from '@/theme/tokens';
import { en } from '@/i18n/en';

interface InstrumentPickerProps {
  entries: InstrumentEntry[];
  onChange: (next: InstrumentEntry[]) => void;
}

/**
 * Frequency-ordered single-select instrument dropdown ("Primary instrument")
 * with "Other" custom text input + "+ Add more" dynamic rows.
 */
export function InstrumentPicker({ entries, onChange }: InstrumentPickerProps) {
  const { colors } = useTheme();
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [search, setSearch] = useState('');

  const filteredPresets = PRESET_INSTRUMENTS.filter((inst) =>
    inst.toLowerCase().includes(search.trim().toLowerCase())
  );

  const handleSelect = (index: number, value: string) => {
    const next = entries.map((e, i) =>
      i === index ? { selected: value, customValue: value === 'Other' ? e.customValue ?? '' : undefined } : e
    );
    onChange(next);
    setOpenIndex(null);
    setSearch('');
  };

  const handleCustomChange = (index: number, text: string) => {
    const next = entries.map((e, i) => (i === index ? { ...e, customValue: text } : e));
    onChange(next);
  };

  const handleAddMore = () => {
    onChange([...entries, { selected: '' }]);
  };

  const handleRemove = (index: number) => {
    if (index === 0) return;
    onChange(entries.filter((_, i) => i !== index));
  };

  return (
    <View style={styles.container}>
      {entries.map((entry, idx) => (
        <View key={idx} style={styles.fieldBlock}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>
            {idx === 0 ? en.onboarding.primaryInstrument : en.onboarding.additionalInstrument}
          </Text>

          <View style={styles.row}>
            <Pressable
              onPress={() => setOpenIndex(idx)}
              accessibilityRole="button"
              accessibilityLabel={
                idx === 0 ? en.onboarding.primaryInstrument : en.onboarding.additionalInstrument
              }
              style={[
                styles.dropdown,
                {
                  backgroundColor: colors.bgInteractive,
                  borderColor: colors.borderDefault,
                },
              ]}
            >
              <Text
                style={{
                  color: entry.selected ? colors.textPrimary : colors.textMuted,
                  fontSize: 14,
                }}
              >
                {entry.selected || 'Select instrument'}
              </Text>
              <ChevronDown size={16} color={colors.textMuted} />
            </Pressable>

            {idx > 0 && (
              <Pressable
                onPress={() => handleRemove(idx)}
                accessibilityRole="button"
                accessibilityLabel="Remove instrument"
                style={[
                  styles.removeBtn,
                  { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle },
                ]}
              >
                <X size={16} color={colors.textMuted} />
              </Pressable>
            )}
          </View>

          {entry.selected === 'Other' && (
            <TextInput
              value={entry.customValue ?? ''}
              onChangeText={(txt) => handleCustomChange(idx, txt)}
              placeholder={en.onboarding.customInstrumentPlaceholder}
              placeholderTextColor={colors.textMuted}
              style={[
                styles.customInput,
                {
                  backgroundColor: colors.bgInteractive,
                  borderColor: colors.brandSecondary,
                  color: colors.textPrimary,
                },
              ]}
            />
          )}
        </View>
      ))}

      <Pressable
        onPress={handleAddMore}
        accessibilityRole="button"
        accessibilityLabel="Add another instrument"
        style={[
          styles.addChip,
          { backgroundColor: colors.brandSecondarySubtle, borderColor: colors.brandSecondary },
        ]}
      >
        <Plus size={14} color={colors.brandSecondary} />
        <Text style={[styles.addChipText, { color: colors.brandSecondary }]}>
          {en.onboarding.addMoreInstrument.replace(/^\+\s*/, '')}
        </Text>
      </Pressable>

      <Modal
        visible={openIndex !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setOpenIndex(null)}
      >
        <ModalBackdrop align="bottom" onPress={() => setOpenIndex(null)}>
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: modalSurfaceColors.background,
                borderColor: modalSurfaceColors.border,
              },
            ]}
          >
            <Text style={[styles.sheetTitle, { color: colors.textPrimary }]}>
              Select instrument
            </Text>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search instruments..."
              placeholderTextColor={colors.textMuted}
              style={[
                styles.customInput,
                {
                  backgroundColor: colors.bgInteractive,
                  borderColor: colors.borderDefault,
                  color: colors.textPrimary,
                },
              ]}
            />
            <ScrollView style={styles.sheetList}>
              {filteredPresets.map((preset) => (
                <Pressable
                  key={preset}
                  onPress={() => openIndex !== null && handleSelect(openIndex, preset)}
                  style={[styles.optionRow, { borderBottomColor: colors.borderSubtle }]}
                >
                  <Text style={{ color: colors.textPrimary, fontSize: 15 }}>
                    {preset === 'Other' ? 'Other (type custom)' : preset}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </ModalBackdrop>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md },
  fieldBlock: { gap: 6 },
  label: { fontSize: 12, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dropdown: {
    flex: 1,
    minHeight: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  removeBtn: {
    width: 44,
    height: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  customInput: {
    minHeight: 44,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  addChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  addChipText: { fontSize: 12, fontWeight: '600' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 8, 23, 0.72)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderTopWidth: 1,
    padding: spacing.lg,
    maxHeight: '70%',
    gap: spacing.md,
  },
  sheetTitle: { fontSize: 18, fontWeight: '700' },
  sheetList: { maxHeight: 340 },
  optionRow: {
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
