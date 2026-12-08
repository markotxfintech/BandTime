import React, { useMemo } from 'react';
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
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, ExternalLink, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react-native';
import {
  fetchUserSubscription,
  restoreBandTimePurchases,
  setSandboxSubscriptionState,
} from '@/api/billing';
import {
  BANDTIME_PLANS,
  LEGAL_URLS,
  computeSubscriptionAccess,
  getPlatformStoreMeta,
  type PlanId,
  type SubscriptionStatus,
} from '@/lib/billing';
import { useBandContext, useTheme } from '@/providers/AppProviders';
import { primitives, radii, spacing } from '@/theme/tokens';

export default function ManageSubscriptionScreen() {
  const { colors } = useTheme();
  const { user, bands } = useBandContext();
  const router = useRouter();
  const queryClient = useQueryClient();
  const storeMeta = useMemo(() => getPlatformStoreMeta(Platform.OS), []);

  const { data: subscription, isLoading } = useQuery({
    queryKey: ['user-subscription', user?.id],
    queryFn: fetchUserSubscription,
    enabled: Boolean(user?.id),
  });

  const access = useMemo(() => computeSubscriptionAccess(subscription), [subscription]);

  const restoreMutation = useMutation({
    mutationFn: restoreBandTimePurchases,
    onSuccess: ({ restored, subscription: updated }) => {
      queryClient.setQueryData(['user-subscription', user?.id], updated);
      Alert.alert(
        restored ? 'Purchases restored' : 'Nothing to restore',
        restored
          ? 'Your BandTime Pro subscription is active.'
          : `No completed ${storeMeta.storeName} purchases found for this account.`
      );
    },
    onError: (err: Error) => Alert.alert('Restore failed', err.message),
  });

  const sandboxMutation = useMutation({
    mutationFn: (params: { status: SubscriptionStatus; planId: PlanId }) =>
      setSandboxSubscriptionState(params),
    onSuccess: (updated) => {
      queryClient.setQueryData(['user-subscription', user?.id], updated);
    },
    onError: (err: Error) => Alert.alert('Sandbox update failed', err.message),
  });

  const plan = subscription ? BANDTIME_PLANS[subscription.plan_id] : BANDTIME_PLANS.annual;

  const badgeColors = {
    success: { bg: primitives.emerald900, border: primitives.emerald500, text: primitives.emerald400 },
    warning: { bg: primitives.amber900, border: primitives.amber500, text: primitives.amber400 },
    danger: { bg: primitives.coral900, border: primitives.coral500, text: primitives.coral400 },
    cyan: { bg: primitives.cyan900, border: primitives.cyan500, text: primitives.cyan300 },
  }[access.badgeTone];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bgCanvas }]} edges={['top', 'bottom']}>
      <View style={[styles.topBar, { borderBottomColor: colors.borderSubtle }]}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Text style={{ color: colors.brandSecondary, fontSize: 14, fontWeight: '700' }}>
            ← Back
          </Text>
        </Pressable>
        <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '800' }}>
          Subscription & Billing
        </Text>
        <View style={{ width: 48 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {isLoading ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <ActivityIndicator color={primitives.cyan400} />
          </View>
        ) : (
          <>
            {/* Status Card */}
            <View
              style={[
                styles.card,
                { backgroundColor: colors.bgSurface, borderColor: badgeColors.border },
              ]}
            >
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Sparkles size={18} color={primitives.yellow500} />
                  <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '800' }}>
                    {access.statusHeadline}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.statusBadge,
                  { backgroundColor: badgeColors.bg, borderColor: badgeColors.border },
                ]}
              >
                <Text style={{ color: badgeColors.text, fontSize: 12, fontWeight: '800' }}>
                  {access.badgeText}
                </Text>
              </View>

              <Text style={{ color: colors.textSecondary, fontSize: 13.5, lineHeight: 20 }}>
                {access.statusSubline}
              </Text>

              <View style={[styles.metaGrid, { borderTopColor: colors.borderSubtle }]}>
                <View style={styles.metaRow}>
                  <Text style={{ color: colors.textMuted, fontSize: 13 }}>Current plan</Text>
                  <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
                    {plan.title} ({plan.priceFormatted}
                    {plan.periodLabel})
                  </Text>
                </View>
                <View style={styles.metaRow}>
                  <Text style={{ color: colors.textMuted, fontSize: 13 }}>Billing store</Text>
                  <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '700' }}>
                    {storeMeta.storeName}
                  </Text>
                </View>
                <View style={styles.metaRow}>
                  <Text style={{ color: colors.textMuted, fontSize: 13 }}>Bands covered</Text>
                  <Text style={{ color: primitives.emerald400, fontSize: 13, fontWeight: '700' }}>
                    {bands.length} active (Unlimited included)
                  </Text>
                </View>
              </View>
            </View>

            {/* Primary Actions */}
            <View style={{ gap: 10 }}>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => router.push('/subscription')}
                style={[styles.actionBtn, { backgroundColor: primitives.magenta500 }]}
              >
                <CreditCard size={17} color={primitives.white} />
                <Text style={{ color: primitives.white, fontSize: 14, fontWeight: '800' }}>
                  {access.effectiveStatus === 'active'
                    ? 'Switch Plan (Annual / Monthly)'
                    : 'Choose Plan & Subscribe'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => Linking.openURL(storeMeta.manageUrl)}
                style={[
                  styles.actionBtn,
                  {
                    backgroundColor: colors.bgSurface,
                    borderWidth: 1,
                    borderColor: colors.borderDefault,
                  },
                ]}
              >
                <ExternalLink size={16} color={primitives.cyan400} />
                <Text style={{ color: primitives.cyan400, fontSize: 14, fontWeight: '700' }}>
                  {storeMeta.manageLabel}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.85}
                disabled={restoreMutation.isPending}
                onPress={() => restoreMutation.mutate()}
                style={[
                  styles.actionBtn,
                  {
                    backgroundColor: colors.bgSurface,
                    borderWidth: 1,
                    borderColor: colors.borderSubtle,
                  },
                ]}
              >
                <RefreshCw size={15} color={colors.textSecondary} />
                <Text style={{ color: colors.textSecondary, fontSize: 14, fontWeight: '700' }}>
                  {restoreMutation.isPending ? 'Restoring...' : 'Restore Purchases'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Dev-only Expo Go QA Sandbox Preview Controls */}
            {__DEV__ ? (
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: 'rgba(232, 225, 56, 0.35)',
                  },
                ]}
              >
                <Text style={{ color: primitives.yellow500, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 }}>
                  EXPO GO QA SANDBOX (DEV ONLY)
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  Simulate subscription states live before TestFlight StoreKit / Play Billing testing:
                </Text>
                <View style={styles.sandboxGrid}>
                  {(
                    [
                      { label: '14d Trial', status: 'trialing', planId: 'annual' },
                      { label: 'Annual Pro', status: 'active', planId: 'annual' },
                      { label: 'Monthly Pro', status: 'active', planId: 'monthly' },
                      { label: 'Expired', status: 'expired', planId: 'monthly' },
                    ] as const
                  ).map((opt) => (
                    <Pressable
                      key={opt.label}
                      disabled={sandboxMutation.isPending}
                      onPress={() =>
                        sandboxMutation.mutate({ status: opt.status, planId: opt.planId })
                      }
                      style={[
                        styles.sandboxChip,
                        { backgroundColor: colors.bgElevated, borderColor: colors.borderDefault },
                      ]}
                    >
                      <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '700' }}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {/* Legal links */}
            <View style={{ alignItems: 'center', gap: 8, paddingTop: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <ShieldCheck size={14} color={colors.textMuted} />
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  BandTime never stores your payment card details.
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Pressable onPress={() => Linking.openURL(LEGAL_URLS.terms)}>
                  <Text style={styles.legalLink}>Terms of Service</Text>
                </Pressable>
                <Pressable onPress={() => Linking.openURL(LEGAL_URLS.privacy)}>
                  <Text style={styles.legalLink}>Privacy Policy</Text>
                </Pressable>
                <Pressable onPress={() => Linking.openURL(LEGAL_URLS.support)}>
                  <Text style={styles.legalLink}>Support</Text>
                </Pressable>
              </View>
            </View>
          </>
        )}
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
    paddingBottom: 40,
    gap: 16,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1.25,
    padding: 18,
    gap: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  metaGrid: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    gap: 8,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  actionBtn: {
    minHeight: 48,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  sandboxGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sandboxChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  legalLink: {
    color: primitives.cyan400,
    fontSize: 12.5,
    fontWeight: '700',
  },
});
