// Pure Cross-Platform Billing, Pricing & Entitlement Logic (Unit-Tested)
// Synced 1:1 with bandtime.app pricing spec (Apple App Store & Google Play)

export type PlanId = 'annual' | 'monthly';
export type SubscriptionStatus = 'trialing' | 'active' | 'grace_period' | 'canceled' | 'expired';
export type BillingStore = 'apple_app_store' | 'google_play' | 'expo_sandbox';

export interface UserSubscriptionRow {
  user_id: string;
  status: SubscriptionStatus;
  plan_id: PlanId;
  store: BillingStore;
  product_id: string | null;
  trial_started_at: string;
  trial_ends_at: string;
  current_period_end: string | null;
  will_renew: boolean;
  original_transaction_id: string | null;
  updated_at: string;
  created_at: string;
}

export interface BandTimePlan {
  id: PlanId;
  title: string;
  badge: string | null;
  priceCents: number;
  priceFormatted: string;
  periodLabel: string;
  monthlyEquivalentFormatted: string;
  savingsPercent: number;
  iosProductId: string;
  androidProductId: string;
  subline: string;
}

export const TRIAL_DURATION_DAYS = 14;

export const LEGAL_URLS = {
  privacy: 'https://bandtime.app/privacy',
  terms: 'https://bandtime.app/terms',
  support: 'https://bandtime.app/support',
} as const;

export const BANDTIME_PLANS: Record<PlanId, BandTimePlan> = {
  annual: {
    id: 'annual',
    title: 'Annual Plan',
    badge: 'Most Popular • Save 20%',
    priceCents: 3800,
    priceFormatted: '$38.00',
    periodLabel: '/ user / year',
    monthlyEquivalentFormatted: '$3.16 / month',
    savingsPercent: 20,
    iosProductId: 'app.bandtime.pro.annual',
    androidProductId: 'bandtime_pro_annual',
    subline: 'Just $3.16 / month — billed annually',
  },
  monthly: {
    id: 'monthly',
    title: 'Monthly Plan',
    badge: null,
    priceCents: 399,
    priceFormatted: '$3.99',
    periodLabel: '/ user / month',
    monthlyEquivalentFormatted: '$3.99 / month',
    savingsPercent: 0,
    iosProductId: 'app.bandtime.pro.monthly',
    androidProductId: 'bandtime_pro_monthly',
    subline: 'Billed monthly — switch to annual anytime to save 20%',
  },
};

export const INCLUDED_FEATURES = [
  'Unlimited band workspaces under one account',
  'Full access to Calendar, Polls, Setlists & Live Stage Mode',
  'Multi-day Touring Itineraries & Print PDF Exports',
  'Gear Inventory, Gear Groups & ATA Carnet Exports',
  'Band File Library (Docs, Audio, Video, Photos) & Event Attachments',
  'Encrypted Personal Touring Document Vault',
] as const;

export const GEAR_REALITY_CHECKS = [
  {
    id: 'strings',
    lead: 'Two sets of 10–46 strings a year',
    rest: ' = total peace of mind for every gig and rehearsal.',
  },
  {
    id: 'sticks',
    lead: 'Three pairs of drumsticks',
    rest: ' = zero double-booked dates or missed soundchecks.',
  },
  {
    id: 'cable',
    lead: 'One broken patch cable',
    rest: ' costs more than a whole month of keeping your entire band organized.',
  },
] as const;

export interface PlatformStoreMeta {
  store: BillingStore;
  storeName: string;
  subscribeCtaPrefix: string;
  manageUrl: string;
  manageLabel: string;
  renewalDisclosure: string;
}

export function getPlatformStoreMeta(platformOS: string): PlatformStoreMeta {
  if (platformOS === 'ios') {
    return {
      store: 'apple_app_store',
      storeName: 'Apple App Store',
      subscribeCtaPrefix: 'Continue with Apple',
      manageUrl: 'https://apps.apple.com/account/subscriptions',
      manageLabel: 'Manage in App Store',
      renewalDisclosure:
        '14-day free trial for new subscribers. Payment will be charged to your Apple ID account at the end of the trial. Subscriptions automatically renew unless canceled at least 24 hours before the end of the current period. Manage or cancel anytime in iOS Settings → Apple Account → Subscriptions.',
    };
  }
  return {
    store: 'google_play',
    storeName: 'Google Play',
    subscribeCtaPrefix: 'Continue with Google Play',
    manageUrl: 'https://play.google.com/store/account/subscriptions',
    manageLabel: 'Manage in Google Play',
    renewalDisclosure:
      '14-day free trial for new subscribers. Payment will be charged to your Google Play account at the end of the trial. Subscriptions automatically renew unless canceled before the renewal date. Manage or cancel anytime in Google Play → Payments & subscriptions.',
  };
}

export function getProductIdForPlatform(planId: PlanId, platformOS: string): string {
  const plan = BANDTIME_PLANS[planId];
  return platformOS === 'ios' ? plan.iosProductId : plan.androidProductId;
}

export interface SubscriptionAccessSummary {
  hasFullAccess: boolean;
  effectiveStatus: SubscriptionStatus;
  daysRemaining: number;
  badgeText: string;
  badgeTone: 'success' | 'warning' | 'danger' | 'cyan';
  statusHeadline: string;
  statusSubline: string;
}

export function computeSubscriptionAccess(
  sub: UserSubscriptionRow | null | undefined,
  now: Date = new Date()
): SubscriptionAccessSummary {
  if (!sub) {
    return {
      hasFullAccess: true,
      effectiveStatus: 'trialing',
      daysRemaining: TRIAL_DURATION_DAYS,
      badgeText: '14-day free trial',
      badgeTone: 'cyan',
      statusHeadline: '14-Day Free Trial Available',
      statusSubline: 'One flat price — 100% of features across unlimited bands.',
    };
  }

  const nowMs = now.getTime();

  if (sub.status === 'trialing') {
    const endMs = new Date(sub.trial_ends_at).getTime();
    const diffDays = Math.max(0, Math.ceil((endMs - nowMs) / (1000 * 60 * 60 * 24)));
    if (endMs <= nowMs) {
      return {
        hasFullAccess: false,
        effectiveStatus: 'expired',
        daysRemaining: 0,
        badgeText: 'Trial ended',
        badgeTone: 'danger',
        statusHeadline: 'Your 14-day free trial has ended',
        statusSubline: 'Choose Annual ($38/yr) or Monthly ($3.99/mo) to keep all bands in sync.',
      };
    }
    return {
      hasFullAccess: true,
      effectiveStatus: 'trialing',
      daysRemaining: diffDays,
      badgeText: `Trial • ${diffDays}d left`,
      badgeTone: diffDays <= 3 ? 'warning' : 'cyan',
      statusHeadline: `${diffDays} ${diffDays === 1 ? 'day' : 'days'} left in your free trial`,
      statusSubline: 'Enjoy 100% of BandTime across unlimited bands. Subscribe anytime.',
    };
  }

  if (sub.status === 'active' || sub.status === 'grace_period') {
    const plan = BANDTIME_PLANS[sub.plan_id];
    const endMs = sub.current_period_end ? new Date(sub.current_period_end).getTime() : null;
    const diffDays =
      endMs !== null ? Math.max(0, Math.ceil((endMs - nowMs) / (1000 * 60 * 60 * 24))) : 365;
    const renewDateText = sub.current_period_end
      ? new Date(sub.current_period_end).toLocaleDateString([], {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      : null;
    return {
      hasFullAccess: true,
      effectiveStatus: sub.status,
      daysRemaining: diffDays,
      badgeText: sub.plan_id === 'annual' ? 'Annual Pro' : 'Monthly Pro',
      badgeTone: 'success',
      statusHeadline: `BandTime ${plan.title} Active`,
      statusSubline: renewDateText
        ? sub.will_renew
          ? `Renews automatically on ${renewDateText}`
          : `Access active until ${renewDateText}`
        : 'Unlimited bands & 100% of features unlocked.',
    };
  }

  if (sub.status === 'canceled') {
    const endMs = sub.current_period_end ? new Date(sub.current_period_end).getTime() : 0;
    const stillActive = endMs > nowMs;
    const diffDays = stillActive
      ? Math.max(1, Math.ceil((endMs - nowMs) / (1000 * 60 * 60 * 24)))
      : 0;
    return {
      hasFullAccess: stillActive,
      effectiveStatus: stillActive ? 'canceled' : 'expired',
      daysRemaining: diffDays,
      badgeText: stillActive ? `Ends in ${diffDays}d` : 'Expired',
      badgeTone: stillActive ? 'warning' : 'danger',
      statusHeadline: stillActive ? 'Subscription canceled (still active)' : 'Subscription expired',
      statusSubline: stillActive
        ? `You keep full access for ${diffDays} more ${diffDays === 1 ? 'day' : 'days'}.`
        : 'Resubscribe anytime to unlock all band workspaces.',
    };
  }

  return {
    hasFullAccess: false,
    effectiveStatus: 'expired',
    daysRemaining: 0,
    badgeText: 'Expired',
    badgeTone: 'danger',
    statusHeadline: 'Subscription expired',
    statusSubline: 'Pick Annual ($38/yr — Save 20%) or Monthly ($3.99/mo) to continue.',
  };
}
