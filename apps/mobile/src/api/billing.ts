// Cross-Platform Subscription & Billing API (Supabase EU + StoreKit / Google Play Adapter)
// In Expo Go, purchases run against the user's Supabase user_subscriptions record so every
// paywall & billing state can be tested end-to-end. For TestFlight / Production native builds,
// wire react-native-purchases (RevenueCat) or expo-iap inside purchaseBandTimePlan().
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import {
  getPlatformStoreMeta,
  getProductIdForPlatform,
  type PlanId,
  type SubscriptionStatus,
  type UserSubscriptionRow,
} from '@/lib/billing';

export async function fetchUserSubscription(): Promise<UserSubscriptionRow> {
  const { data, error } = await supabase.rpc('ensure_user_subscription');
  if (error) throw new Error(error.message);
  return data as UserSubscriptionRow;
}

export async function purchaseBandTimePlan(planId: PlanId): Promise<UserSubscriptionRow> {
  const {
    data: { user },
    error: authErr,
  } = await supabase.auth.getUser();
  if (authErr || !user) throw new Error('Please sign in to subscribe.');

  const storeMeta = getPlatformStoreMeta(Platform.OS);
  const productId = getProductIdForPlatform(planId, Platform.OS);
  const periodDays = planId === 'annual' ? 365 : 30;
  const periodEnd = new Date(Date.now() + periodDays * 24 * 60 * 60 * 1000).toISOString();

  // Ensure row exists first
  await supabase.rpc('ensure_user_subscription');

  const { data, error } = await supabase
    .from('user_subscriptions')
    .update({
      status: 'active',
      plan_id: planId,
      store: storeMeta.store,
      product_id: productId,
      current_period_end: periodEnd,
      will_renew: true,
    })
    .eq('user_id', user.id)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as UserSubscriptionRow;
}

export async function restoreBandTimePurchases(): Promise<{
  restored: boolean;
  subscription: UserSubscriptionRow;
}> {
  const sub = await fetchUserSubscription();
  const restored = sub.status === 'active' || sub.status === 'grace_period';
  return { restored, subscription: sub };
}

/**
 * Dev/QA helper for testing all subscription states live inside Expo Go before TestFlight.
 */
export async function setSandboxSubscriptionState(params: {
  status: SubscriptionStatus;
  planId: PlanId;
}): Promise<UserSubscriptionRow> {
  const {
    data: { user },
    error: authErr,
  } = await supabase.auth.getUser();
  if (authErr || !user) throw new Error('Not authenticated');

  const now = Date.now();
  const storeMeta = getPlatformStoreMeta(Platform.OS);
  const productId = getProductIdForPlatform(params.planId, Platform.OS);

  const patch: Record<string, unknown> = {
    status: params.status,
    plan_id: params.planId,
    store: storeMeta.store,
    product_id: productId,
    will_renew: params.status === 'active' || params.status === 'trialing',
  };

  if (params.status === 'trialing') {
    patch.trial_started_at = new Date(now).toISOString();
    patch.trial_ends_at = new Date(now + 14 * 24 * 60 * 60 * 1000).toISOString();
    patch.current_period_end = null;
  } else if (params.status === 'active') {
    const days = params.planId === 'annual' ? 365 : 30;
    patch.current_period_end = new Date(now + days * 24 * 60 * 60 * 1000).toISOString();
  } else if (params.status === 'expired') {
    patch.trial_ends_at = new Date(now - 24 * 60 * 60 * 1000).toISOString();
    patch.current_period_end = new Date(now - 24 * 60 * 60 * 1000).toISOString();
    patch.will_renew = false;
  }

  await supabase.rpc('ensure_user_subscription');
  const { data, error } = await supabase
    .from('user_subscriptions')
    .update(patch)
    .eq('user_id', user.id)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as UserSubscriptionRow;
}
