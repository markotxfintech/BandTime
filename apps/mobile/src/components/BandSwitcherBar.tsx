import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChevronDown, Plus } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { ModalBackdrop, modalSurfaceColors } from '@/components/ModalBackdrop';
import { radii, spacing } from '@/theme/tokens';

/**
 * Persistent top Band Switcher header pill (AC-02, AC-03).
 */
export function BandSwitcherBar() {
  const { colors } = useTheme();
  const { t, tr } = useI18n();
  const { bands, activeBand, selectBand } = useBandContext();
  const [open, setOpen] = useState(false);
  const router = useRouter();

  return (
    <>
      <View style={styles.bar}>
        <Pressable
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={t.bands.switchBand}
          style={[
            styles.pill,
            { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault },
          ]}
        >
          <View
            style={[
              styles.dot,
              { backgroundColor: activeBand?.band.color_hex ?? colors.brandSecondary },
            ]}
          />
          <Text style={[styles.bandName, { color: colors.textPrimary }]} numberOfLines={1}>
            {activeBand ? activeBand.band.name : t.bands.allBands}
          </Text>
          <ChevronDown size={16} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => selectBand(null)}
          accessibilityRole="button"
          style={[
            styles.allChip,
            {
              backgroundColor: activeBand === null ? colors.brandSecondarySubtle : colors.bgInteractive,
              borderColor: activeBand === null ? colors.brandSecondary : colors.borderSubtle,
            },
          ]}
        >
          <Text
            style={{
              color: activeBand === null ? colors.brandSecondary : colors.textSecondary,
              fontSize: 12,
              fontWeight: '600',
            }}
          >
            {t.bands.allBands}
          </Text>
        </Pressable>
      </View>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <ModalBackdrop align="bottom" onPress={() => setOpen(false)}>
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: modalSurfaceColors.background,
                borderColor: modalSurfaceColors.border,
              },
            ]}
          >
            <Text style={[styles.sheetTitle, { color: colors.textPrimary }]}>
              {t.bands.switchBand}
            </Text>

            <ScrollView style={styles.list}>
              {bands.map((item) => {
                const selected = item.band_id === activeBand?.band_id;
                return (
                  <Pressable
                    key={item.band_id}
                    onPress={async () => {
                      await selectBand(item.band_id);
                      setOpen(false);
                    }}
                    style={[
                      styles.row,
                      {
                        backgroundColor: selected ? colors.bgElevated : 'transparent',
                        borderColor: selected ? item.band.color_hex : colors.borderSubtle,
                      },
                    ]}
                  >
                    <View style={[styles.dot, { backgroundColor: item.band.color_hex }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>
                        {item.band.name}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                        {tr('Role', 'Uloga')}: {item.role === 'owner' ? tr('Owner', 'Vlasnik') : item.role === 'admin' ? 'Admin' : tr('Member', 'Član')}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Pressable
              onPress={() => {
                setOpen(false);
                router.push('/(auth)/create-band');
              }}
              style={[
                styles.createRow,
                { backgroundColor: colors.brandPrimarySubtle, borderColor: colors.brandPrimary },
              ]}
            >
              <Plus size={16} color={colors.brandPrimary} />
              <Text style={{ color: colors.brandPrimary, fontWeight: '700', fontSize: 14 }}>
                {t.onboarding.createBandButton}
              </Text>
            </Pressable>
          </View>
        </ModalBackdrop>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: 34,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radii.full,
    borderWidth: 1,
    maxWidth: '68%',
  },
  dot: { width: 10, height: 10, borderRadius: 999 },
  bandName: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  allChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 8, 23, 0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderTopWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
    maxHeight: '65%',
  },
  sheetTitle: { fontSize: 18, fontWeight: '700' },
  list: { maxHeight: 280 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radii.lg,
    borderWidth: 1,
    marginBottom: 8,
  },
  createRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: radii.md,
    borderWidth: 1,
  },
});
