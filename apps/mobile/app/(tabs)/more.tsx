import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Bell,
  ChevronRight,
  MapPin,
  PlusCircle,
  Settings,
  Shield,
} from 'lucide-react-native';
import {
  BandFileIcon,
  BandInstrumentIcon,
  BandMemberIcon,
  BandSongIcon,
} from '@/components/BandTimeIcons';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { BandSwitcherBar } from '@/components/BandSwitcherBar';
import { en } from '@/i18n/en';
import { primitives, radii, spacing } from '@/theme/tokens';

interface MenuItemRowProps {
  icon: React.ReactNode;
  iconBg: string;
  title: string;
  subtitle: string;
  disabled?: boolean;
  onPress: () => void;
}

function MenuItemRow({ icon, iconBg, title, subtitle, disabled, onPress }: MenuItemRowProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.menuRow,
        {
          borderBottomColor: colors.borderSubtle,
          opacity: disabled ? 0.45 : 1,
        },
      ]}
    >
      <View style={[styles.iconBox, { backgroundColor: iconBg }]}>{icon}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}>{title}</Text>
        <Text style={{ color: colors.textMuted, fontSize: 12 }} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <ChevronRight size={16} color={colors.textMuted} />
    </Pressable>
  );
}

export default function MoreScreen() {
  const { colors } = useTheme();
  const { activeBand, signOut } = useBandContext();
  const router = useRouter();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BandSwitcherBar />

        <Text style={[styles.h1, { color: colors.textPrimary }]}>More</Text>

        {/* Band tools card */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={{ color: colors.brandPrimary, fontSize: 12, fontWeight: '700', paddingHorizontal: 14, paddingTop: 14 }}>
            Band tools
          </Text>
          <MenuItemRow
            icon={<BandSongIcon size={20} color={primitives.magenta300} />}
            iconBg={primitives.magenta900}
            title={`${en.setlists.title} & ${en.setlists.songsTitle.toLowerCase()}`}
            subtitle="Medleys, streaming links, PDF & live stage mode"
            disabled={!activeBand}
            onPress={() => router.push('/setlists')}
          />
          <MenuItemRow
            icon={<BandInstrumentIcon size={20} color={primitives.cyan300} />}
            iconBg={primitives.cyan900}
            title={en.equipment.title}
            subtitle="Personal & band gear, weights, private serials"
            onPress={() => router.push('/equipment')}
          />
          <MenuItemRow
            icon={<BandFileIcon size={20} color={primitives.yellow500} />}
            iconBg={primitives.yellow900}
            title="File management"
            subtitle="Documents, photos, audio & video library"
            disabled={!activeBand}
            onPress={() => router.push('/files')}
          />
          <MenuItemRow
            icon={<MapPin size={18} color={primitives.yellow300} />}
            iconBg={primitives.yellow900}
            title={en.studios.title}
            subtitle="Shared directory of local rehearsal rooms"
            onPress={() => router.push('/studios')}
          />
        </View>

        {/* Workspace card */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={{ color: colors.brandSecondary, fontSize: 12, fontWeight: '700', paddingHorizontal: 14, paddingTop: 14 }}>
            Workspace
          </Text>
          <MenuItemRow
            icon={<BandMemberIcon size={20} color={primitives.violet300} />}
            iconBg={primitives.violet900}
            title={en.bands.members}
            subtitle="Roster, roles & 7-day invite links"
            disabled={!activeBand}
            onPress={() => router.push('/band/members')}
          />
          <MenuItemRow
            icon={<Settings size={18} color={primitives.cyan300} />}
            iconBg={primitives.cyan900}
            title="Band settings"
            subtitle="Band color, time zone & ownership"
            disabled={!activeBand}
            onPress={() => router.push('/band/settings')}
          />
          <MenuItemRow
            icon={<PlusCircle size={18} color={primitives.emerald400} />}
            iconBg={primitives.emerald900}
            title={en.onboarding.createBandButton}
            subtitle="Start a new isolated band workspace"
            onPress={() => router.push('/(auth)/create-band')}
          />
        </View>

        {/* Account & Privacy card */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={{ color: primitives.violet300, fontSize: 12, fontWeight: '700', paddingHorizontal: 14, paddingTop: 14 }}>
            Account & privacy
          </Text>
          <MenuItemRow
            icon={<Bell size={18} color={primitives.amber400} />}
            iconBg={primitives.amber900}
            title={en.notifications.title}
            subtitle="Band alerts, invitations & reminders"
            onPress={() => router.push('/notifications')}
          />
          <MenuItemRow
            icon={<Shield size={18} color={primitives.emerald400} />}
            iconBg={primitives.emerald900}
            title="Settings and privacy"
            subtitle="Cross-band privacy, theme & data export"
            onPress={() => router.push('/settings/profile')}
          />
        </View>

        <Pressable onPress={signOut} style={styles.logoutBtn}>
          <Text style={{ color: primitives.white, fontSize: 15, fontWeight: '800' }}>
            {en.auth.logout}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: 112, gap: 14 },
  h1: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoutBtn: {
    backgroundColor: primitives.coral500,
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
});
