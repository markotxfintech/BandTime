import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  BookOpen,
  ChevronRight,
  CreditCard,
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
import { fetchUserSubscription } from '@/api/billing';
import { computeSubscriptionAccess } from '@/lib/billing';
import { useBandContext, useI18n, useTheme } from '@/providers/AppProviders';
import { BandSwitcherBar } from '@/components/BandSwitcherBar';
import { primitives, radii, spacing } from '@/theme/tokens';

interface MenuItemRowProps {
  icon: React.ReactNode;
  iconBg: string;
  title: string;
  subtitle: string;
  badgeText?: string;
  disabled?: boolean;
  onPress: () => void;
}

function MenuItemRow({ icon, iconBg, title, subtitle, badgeText, disabled, onPress }: MenuItemRowProps) {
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
      {badgeText ? (
        <View style={styles.badgePill}>
          <Text style={styles.badgePillText}>{badgeText}</Text>
        </View>
      ) : null}
      <ChevronRight size={16} color={colors.textMuted} />
    </Pressable>
  );
}

export default function MoreScreen() {
  const { colors } = useTheme();
  const { user, activeBand, signOut } = useBandContext();
  const { t, tr } = useI18n();
  const router = useRouter();

  const { data: subscription } = useQuery({
    queryKey: ['user-subscription', user?.id],
    queryFn: fetchUserSubscription,
    enabled: Boolean(user?.id),
  });
  const subAccess = useMemo(() => computeSubscriptionAccess(subscription), [subscription]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BandSwitcherBar />

        <Text style={[styles.h1, { color: colors.textPrimary }]}>{t.tabs.more}</Text>

        {/* Band tools card */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={{ color: colors.brandPrimary, fontSize: 12, fontWeight: '700', paddingHorizontal: 14, paddingTop: 14 }}>
            {tr('Band tools', 'Alati za bend')}
          </Text>
          <MenuItemRow
            icon={<BandSongIcon size={20} color={primitives.magenta300} />}
            iconBg={primitives.magenta900}
            title={`${t.setlists.title} & ${t.setlists.songsTitle.toLowerCase()}`}
            subtitle={tr(
              'Medleys, streaming links, PDF & live stage mode',
              'Medliji, linkovi, PDF i scenski režim'
            )}
            disabled={!activeBand}
            onPress={() => router.push('/setlists')}
          />
          <MenuItemRow
            icon={<BandInstrumentIcon size={20} color={primitives.cyan300} />}
            iconBg={primitives.cyan900}
            title={t.equipment.title}
            subtitle={tr(
              'Personal & band gear, weights, private serials',
              'Lična i bend oprema, težine, serijski brojevi'
            )}
            onPress={() => router.push('/equipment')}
          />
          <MenuItemRow
            icon={<BandFileIcon size={20} color={primitives.yellow500} />}
            iconBg={primitives.yellow900}
            title={tr('File management', 'Fajlovi benda')}
            subtitle={tr(
              'Documents, photos, audio & video library',
              'Dokumenti, fotografije, audio i video biblioteka'
            )}
            disabled={!activeBand}
            onPress={() => router.push('/files')}
          />
          <MenuItemRow
            icon={<MapPin size={18} color={primitives.yellow300} />}
            iconBg={primitives.yellow900}
            title={t.studios.title}
            subtitle={tr(
              'Shared directory of local rehearsal rooms',
              'Deljeni imenik studija za probe'
            )}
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
            {tr('Workspace', 'Radni prostor')}
          </Text>
          <MenuItemRow
            icon={<BandMemberIcon size={20} color={primitives.violet300} />}
            iconBg={primitives.violet900}
            title={t.bands.members}
            subtitle={tr('Roster, roles & 7-day invite links', 'Članovi, uloge i pozivnice')}
            disabled={!activeBand}
            onPress={() => router.push('/band/members')}
          />
          <MenuItemRow
            icon={<Settings size={18} color={primitives.cyan300} />}
            iconBg={primitives.cyan900}
            title={tr('Band settings', 'Podešavanja benda')}
            subtitle={tr(
              'Band icon, links, photos, color & ownership',
              'Ikonica benda, linkovi, slike, boja i vlasništvo'
            )}
            disabled={!activeBand}
            onPress={() => router.push('/band/settings')}
          />
          <MenuItemRow
            icon={<PlusCircle size={18} color={primitives.emerald400} />}
            iconBg={primitives.emerald900}
            title={t.onboarding.createBandButton}
            subtitle={tr(
              'Start a new isolated band workspace',
              'Pokreni novi prostor za svoj bend'
            )}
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
            {tr('Account & privacy', 'Nalog i privatnost')}
          </Text>
          <MenuItemRow
            icon={<CreditCard size={18} color={primitives.yellow500} />}
            iconBg="#3D3A17"
            title={tr('Subscription & Billing', 'Pretplata i naplata')}
            subtitle={tr(
              '14-day free trial • $38/yr or $3.99/mo • All bands',
              '14 dana besplatno • $38/god ili $3.99/mes • Svi bendovi'
            )}
            badgeText={subAccess.badgeText}
            onPress={() =>
              router.push(
                subAccess.effectiveStatus === 'active' ? '/subscription/manage' : '/subscription'
              )
            }
          />
          <MenuItemRow
            icon={<Bell size={18} color={primitives.amber400} />}
            iconBg={primitives.amber900}
            title={t.notifications.title}
            subtitle={tr(
              'Band alerts, invitations & reminders',
              'Obaveštenja benda, pozivnice i podsetnici'
            )}
            onPress={() => router.push('/notifications')}
          />
          <MenuItemRow
            icon={<BookOpen size={18} color={primitives.cyan300} />}
            iconBg={primitives.cyan900}
            title={tr('Quick app guide', 'Brzi vodič kroz aplikaciju')}
            subtitle={tr(
              'Re-open the 6-screen BandTime intro tour',
              'Ponovo otvori uvodni vodič kroz BandTime'
            )}
            onPress={() => router.push('/intro')}
          />
          <MenuItemRow
            icon={<Shield size={18} color={primitives.emerald400} />}
            iconBg={primitives.emerald900}
            title={t.privacy.title}
            subtitle={tr(
              'Profile photo, language, privacy & theme',
              'Profilna slika, jezik, privatnost i tema'
            )}
            onPress={() => router.push('/settings/profile')}
          />
        </View>

        <Pressable onPress={signOut} style={styles.logoutBtn}>
          <Text style={{ color: primitives.white, fontSize: 15, fontWeight: '800' }}>
            {t.auth.logout}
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
  badgePill: {
    backgroundColor: '#3D3A17',
    borderWidth: 1,
    borderColor: 'rgba(232, 225, 56, 0.45)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  badgePillText: {
    color: primitives.yellow500,
    fontSize: 10.5,
    fontWeight: '800',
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
