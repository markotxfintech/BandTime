import { describe, expect, it } from 'vitest';
import {
  BANDTIME_PLANS,
  GEAR_REALITY_CHECKS,
  INCLUDED_FEATURES,
  TRIAL_DURATION_DAYS,
  computeSubscriptionAccess,
  getPlatformStoreMeta,
  getProductIdForPlatform,
  type UserSubscriptionRow,
} from '@/lib/billing';

function makeSub(overrides: Partial<UserSubscriptionRow> = {}): UserSubscriptionRow {
  const now = new Date('2026-12-08T10:00:00Z');
  return {
    user_id: 'user-1',
    status: 'trialing',
    plan_id: 'annual',
    store: 'apple_app_store',
    product_id: 'app.bandtime.pro.annual',
    trial_started_at: now.toISOString(),
    trial_ends_at: new Date(now.getTime() + 14 * 86400_000).toISOString(),
    current_period_end: null,
    will_renew: true,
    original_transaction_id: null,
    updated_at: now.toISOString(),
    created_at: now.toISOString(),
    ...overrides,
  };
}

describe('Cross-Platform Billing & Uniform Pricing (bandtime.app)', () => {
  it('matches bandtime.app uniform pricing: $38.00/year (Save 20%) and $3.99/month with 14-day trial', () => {
    expect(TRIAL_DURATION_DAYS).toBe(14);
    expect(BANDTIME_PLANS.annual.priceCents).toBe(3800);
    expect(BANDTIME_PLANS.annual.priceFormatted).toBe('$38.00');
    expect(BANDTIME_PLANS.annual.monthlyEquivalentFormatted).toBe('$3.16 / month');
    expect(BANDTIME_PLANS.annual.savingsPercent).toBe(20);
    expect(BANDTIME_PLANS.monthly.priceCents).toBe(399);
    expect(BANDTIME_PLANS.monthly.priceFormatted).toBe('$3.99');
    expect(INCLUDED_FEATURES).toHaveLength(6);
    expect(GEAR_REALITY_CHECKS).toHaveLength(3);
  });

  it('returns platform-specific App Store and Google Play metadata and product IDs', () => {
    const ios = getPlatformStoreMeta('ios');
    expect(ios.store).toBe('apple_app_store');
    expect(ios.manageUrl).toContain('apps.apple.com');
    expect(getProductIdForPlatform('annual', 'ios')).toBe('app.bandtime.pro.annual');

    const android = getPlatformStoreMeta('android');
    expect(android.store).toBe('google_play');
    expect(android.manageUrl).toContain('play.google.com');
    expect(getProductIdForPlatform('monthly', 'android')).toBe('bandtime_pro_monthly');
  });

  it('grants full access during active 14-day trial and blocks when trial expires', () => {
    const now = new Date('2026-12-08T10:00:00Z');
    const activeTrial = computeSubscriptionAccess(makeSub(), now);
    expect(activeTrial.hasFullAccess).toBe(true);
    expect(activeTrial.daysRemaining).toBe(14);
    expect(activeTrial.badgeText).toBe('Trial • 14d left');

    const expiredTrial = computeSubscriptionAccess(
      makeSub({ trial_ends_at: '2026-12-07T10:00:00Z' }),
      now
    );
    expect(expiredTrial.hasFullAccess).toBe(false);
    expect(expiredTrial.effectiveStatus).toBe('expired');
  });

  it('computes active annual and canceled-with-remaining-days states accurately', () => {
    const now = new Date('2026-12-08T10:00:00Z');
    const annual = computeSubscriptionAccess(
      makeSub({
        status: 'active',
        plan_id: 'annual',
        current_period_end: '2027-12-08T10:00:00Z',
      }),
      now
    );
    expect(annual.hasFullAccess).toBe(true);
    expect(annual.badgeText).toBe('Annual Pro');
    expect(annual.badgeTone).toBe('success');

    const canceledStillActive = computeSubscriptionAccess(
      makeSub({
        status: 'canceled',
        plan_id: 'monthly',
        will_renew: false,
        current_period_end: '2026-12-12T10:00:00Z',
      }),
      now
    );
    expect(canceledStillActive.hasFullAccess).toBe(true);
    expect(canceledStillActive.daysRemaining).toBe(4);
  });
});
