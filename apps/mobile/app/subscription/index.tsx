import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CreditCard, ExternalLink, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react-native';
import { BandTimeLogoFull } from '@/components/BrandLogo';
import {
  BandInstrumentIcon,
  BandMegaphoneIcon,
  BandSongIcon,
} from '@/components/BandTimeIcons';
import {
  fetchUserSubscription,
  purchaseBandTimePlan,
  restoreBandTimePurchases,
} from '@/api/billing';
import {
  BANDTIME_PLANS,
  GEAR_REALITY_CHECKS,
  INCLUDED_FEATURES,
  LEGAL_URLS,
  computeSubscriptionAccess,
  getPlatformStoreMeta,
  type PlanId,
} from '@/lib/billing';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { primitives, radii, spacing } from '@/theme/tokens';

export default function SubscriptionPaywallScreen() {
  const { colors } = useTheme();
  const { user } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [selectedPlan, setSelectedPlan] = useState<PlanId>('annual');
  const storeMeta = useMemo(() => getPlatformStoreMeta(Platform.OS), []);

  const { data: subscription, isLoading } = useQuery({
    queryKey: ['user-subscription', user?.id],
    queryFn: fetchUserSubscription,
    enabled: Boolean(user?.id),
  });

  const access = useMemo(
    () => computeSubscriptionAccess(subscription),
    [subscription]
  );

  const purchaseMutation = useMutation({
    mutationFn: (planId: PlanId) => purchaseBandTimePlan(planId),
    onSuccess: (updated) => {
      queryClient.setQueryData(['user-subscription', user?.id], updated);
      const plan = BANDTIME_PLANS[updated.plan_id];
      Alert.alert(
        'You are In The Pocket!',
        `BandTime ${plan.title} (${plan.priceFormatted}${plan.periodLabel}) is now active across all your bands.`,
        [{ text: 'Awesome', onPress: () => router.replace('/subscription/manage') }]
      );
    },
    onError: (err: Error) => {
      Alert.alert('Could not complete purchase', err.message);
    },
  });

  const restoreMutation = useMutation({
    mutationFn: restoreBandTimePurchases,
    onSuccess: ({ restored, subscription: updated }) => {
      queryClient.setQueryData(['user-subscription', user?.id], updated);
      if (restored) {
        Alert.alert('Purchases restored', 'Your active BandTime Pro subscription has been restored.');
      } else {
        Alert.alert(
          'No active paid subscription found',
          `No completed ${storeMeta.storeName} purchase was found for this account.`
        );
      }
    },
    onError: (err: Error) => {
      Alert.alert('Restore failed', err.message);
    },
  });

  const chosen = BANDTIME_PLANS[selectedPlan];
  const isCurrentActivePlan =
    subscription?.status === 'active' && subscription.plan_id === selectedPlan;

  const ctaLabel = purchaseMutation.isPending
    ? 'Processing...'
    : isCurrentActivePlan
    ? `Current Plan • ${chosen.title}`
    : access.effectiveStatus === 'trialing'
    ? `${storeMeta.subscribeCtaPrefix} • ${chosen.priceFormatted}`
    : `Start 14-Day Free Trial • ${chosen.priceFormatted}`;

  const badgeColors = {
    success: { bg: primitives.emerald900, border: primitives.emerald500, text: primitives.emerald400 },
    warning: { bg: primitives.amber900, border: primitives.amber500, text: primitives.amber400 },
    danger: { bg: primitives.coral900, border: primitives.coral500, text: primitives.coral400 },
    cyan: { bg: primitives.cyan900, border: primitives.cyan500, text: primitives.cyan300 },
  }[access.badgeTone];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={[styles.topBar, { borderBottomColor: colors.borderSubtle }]}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
            ← Back
          </Text>
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Pressable
            onPress={() => restoreMutation.mutate()}
            disabled={restoreMutation.isPending}
            hitSlop={8}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
          >
            <RefreshCw size={13} color={colors.textSecondary} />
            <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '700' }}>
              {restoreMutation.isPending ? 'Restoring...' : 'Restore'}
            </Text>
          </Pressable>
          <Pressable onPress={() => router.push('/subscription/manage')} hitSlop={8}>
            <Text style={{ color: primitives.cyan400, fontSize: 13, fontWeight: '700' }}>
              Status
            </Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Brand Hero */}
        <View style={styles.heroBlock}>
          <BandTimeLogoFull scale={0.62} />
          <View
            style={[
              styles.statusPill,
              { backgroundColor: badgeColors.bg, borderColor: badgeColors.border },
            ]}
          >
            <Sparkles size={12} color={badgeColors.text} />
            <Text style={{ color: badgeColors.text, fontSize: 11.5, fontWeight: '800' }}>
              {isLoading ? 'Checking status...' : access.badgeText}
            </Text>
          </View>

          <Text style={[styles.headline, { color: colors.textPrimary }]}>
            One fair price. Full power for every member.
          </Text>
          <Text style={[styles.subheadline, { color: colors.textSecondary }]}>
            Play in three bands? You still pay once. One account covers unlimited bands with 100% of
            features — no crippled read-only tiers.
          </Text>
        </View>

        {/* Plan Selector Cards (Annual + Monthly) */}
        <View style={styles.planStack}>
          {(['annual', 'monthly'] as const).map((planId) => {
            const plan = BANDTIME_PLANS[planId];
            const selected = selectedPlan === planId;
            return (
              <TouchableOpacity
                key={planId}
                activeOpacity={0.88}
                onPress={() => setSelectedPlan(planId)}
                style={[
                  styles.planCard,
                  {
                    backgroundColor: selected ? '#27223B' : colors.bgSurface,
                    borderColor: selected ? primitives.magenta500 : colors.borderSubtle,
                    borderWidth: selected ? 2 : 1,
                  },
                ]}
              >
                <View style={styles.planTopRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View
                      style={[
                        styles.radioOuter,
                        {
                          borderColor: selected ? primitives.magenta500 : colors.borderStrong,
                          backgroundColor: selected ? primitives.magenta500 : 'transparent',
                        },
                      ]}
                    >
                      {selected ? <Check size={12} color={primitives.white} strokeWidth={3} /> : null}
                    </View>
                    <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '800' }}>
                      {plan.title}
                    </Text>
                  </View>

                  {plan.badge ? (
                    <View style={styles.popularBadge}>
                      <Text style={styles.popularBadgeText}>{plan.badge}</Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.priceLine}>
                  <Text style={[styles.priceBig, { color: colors.textPrimary }]}>
                    {plan.priceFormatted}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '600' }}>
                    {plan.periodLabel}
                  </Text>
                </View>

                <Text
                  style={{
                    color: planId === 'annual' ? primitives.emerald400 : colors.textSecondary,
                    fontSize: 12.5,
                    fontWeight: '700',
                  }}
                >
                  {plan.subline}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Primary Stage Neon CTA */}
        <TouchableOpacity
          activeOpacity={0.88}
          disabled={purchaseMutation.isPending || isCurrentActivePlan}
          onPress={() => purchaseMutation.mutate(selectedPlan)}
          style={{ opacity: purchaseMutation.isPending || isCurrentActivePlan ? 0.7 : 1 }}
        >
          <LinearGradient
            colors={[primitives.magenta500, primitives.violet500]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.ctaGradient}
          >
            {purchaseMutation.isPending ? (
              <ActivityIndicator color={primitives.white} size="small" />
            ) : (
              <CreditCard size={18} color={primitives.white} />
            )}
            <Text style={styles.ctaText}>{ctaLabel}</Text>
          </LinearGradient>
        </TouchableOpacity>

        <Text style={[styles.ctaFootnote, { color: colors.textMuted }]}>
          14 days free for new users. Billed via {storeMeta.storeName}. Cancel anytime.
        </Text>

        {/* Included Features */}
        <View
          style={[
            styles.infoCard,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={styles.cardEyebrow}>INCLUDED IN EVERY ACCOUNT</Text>
          <View style={{ gap: 10 }}>
            {INCLUDED_FEATURES.map((feat) => (
              <View key={feat} style={styles.checkRow}>
                <View style={styles.checkCircle}>
                  <Check size={12} color={primitives.emerald400} strokeWidth={3} />
                </View>
                <Text style={[styles.checkText, { color: colors.textSecondary }]}>{feat}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Gear Reality Check ("Put it in perspective") */}
        <View
          style={[
            styles.infoCard,
            { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
          ]}
        >
          <Text style={[styles.cardEyebrow, { color: primitives.yellow500 }]}>
            GEAR REALITY CHECK
          </Text>
          <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
            Put it in perspective:
          </Text>

          <View style={{ gap: 10 }}>
            {GEAR_REALITY_CHECKS.map((item) => (
              <View
                key={item.id}
                style={[
                  styles.realityRow,
                  { backgroundColor: colors.bgElevated, borderColor: colors.borderSubtle },
                ]}
              >
                <View style={styles.realityIconSlot}>
                  {item.id === 'strings' ? (
                    <BandInstrumentIcon size={20} color={primitives.yellow500} />
                  ) : item.id === 'sticks' ? (
                    <BandSongIcon size={20} color={primitives.yellow500} />
                  ) : (
                    <BandMegaphoneIcon size={20} color={primitives.yellow500} />
                  )}
                </View>
                <Text style={{ flex: 1, color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
                  <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{item.lead}</Text>
                  {item.rest}
                </Text>
              </View>
            ))}
          </View>

          <Text style={{ color: primitives.yellow500, fontSize: 12.5, fontWeight: '700', marginTop: 2 }}>
            No tiers. No hidden admin fees. One account covers every band you play in.
          </Text>
        </View>

        {/* Manage Subscription & Store Links */}
        <View style={styles.storeLinksRow}>
          <Pressable
            onPress={() => Linking.openURL(storeMeta.manageUrl)}
            style={[
              styles.secondaryLinkBtn,
              { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle },
            ]}
          >
            <ExternalLink size={14} color={primitives.cyan400} />
            <Text style={{ color: primitives.cyan400, fontSize: 13, fontWeight: '700' }}>
              {storeMeta.manageLabel}
            </Text>
          </Pressable>
        </View>

        {/* Mandatory Apple App Store & Google Play Legal Disclosure */}
        <View style={styles.legalBlock}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center' }}>
            <ShieldCheck size={14} color={colors.textMuted} />
            <Text style={{ color: colors.textMuted, fontSize: 11.5, fontWeight: '700' }}>
              Secure billing via {storeMeta.storeName} • EU Cloud Privacy
            </Text>
          </View>

          <Text style={[styles.disclosureText, { color: colors.textMuted }]}>
            {storeMeta.renewalDisclosure}
          </Text>

          <View style={styles.legalLinksRow}>
            <Pressable onPress={() => Linking.openURL(LEGAL_URLS.terms)} hitSlop={8}>
              <Text style={styles.legalLink}>Terms of Service</Text>
            </Pressable>
            <Text style={{ color: colors.textMuted }}>•</Text>
            <Pressable onPress={() => Linking.openURL(LEGAL_URLS.privacy)} hitSlop={8}>
              <Text style={styles.legalLink}>Privacy Policy</Text>
            </Pressable>
            <Text style={{ color: colors.textMuted }}>•</Text>
            <Pressable onPress={() => Linking.openURL(LEGAL_URLS.support)} hitSlop={8}>
              <Text style={styles.legalLink}>Support</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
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
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: 44,
    gap: 16,
  },
  heroBlock: {
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radii.full,
    borderWidth: 1,
    marginTop: 4,
  },
  headline: {
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.4,
    lineHeight: 30,
  },
  subheadline: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 8,
  },
  planStack: {
    gap: 12,
  },
  planCard: {
    borderRadius: 18,
    padding: 16,
    gap: 8,
  },
  planTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  popularBadge: {
    backgroundColor: '#3D3A17',
    borderColor: 'rgba(232, 225, 56, 0.55)',
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  popularBadgeText: {
    color: primitives.yellow500,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  priceLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 2,
  },
  priceBig: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  ctaGradient: {
    minHeight: 54,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 18,
    shadowColor: primitives.magenta500,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 8,
  },
  ctaText: {
    color: primitives.white,
    fontSize: 15,
    fontWeight: '800',
  },
  ctaFootnote: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: -8,
  },
  infoCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  cardEyebrow: {
    color: primitives.cyan400,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: primitives.emerald900,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 20,
  },
  realityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  realityIconSlot: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#2A2540',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storeLinksRow: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  secondaryLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  legalBlock: {
    gap: 10,
    paddingTop: 4,
    paddingHorizontal: 4,
  },
  disclosureText: {
    fontSize: 11,
    lineHeight: 16.5,
    textAlign: 'center',
  },
  legalLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  legalLink: {
    color: primitives.cyan400,
    fontSize: 12,
    fontWeight: '700',
  },
});
