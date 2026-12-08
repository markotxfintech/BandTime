-- ============================================================================
-- BandTime v1.3: Cross-Platform User Subscriptions (iOS App Store & Google Play)
-- Uniform pricing: 14-day free trial, $38.00/year ($3.16/mo, Save 20%) or $3.99/month.
-- One subscription follows the musician across unlimited band workspaces.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_subscriptions (
  user_id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  status             TEXT NOT NULL DEFAULT 'trialing'
                     CHECK (status IN ('trialing', 'active', 'grace_period', 'canceled', 'expired')),
  plan_id            TEXT NOT NULL DEFAULT 'annual'
                     CHECK (plan_id IN ('annual', 'monthly')),
  store              TEXT NOT NULL DEFAULT 'expo_sandbox'
                     CHECK (store IN ('apple_app_store', 'google_play', 'expo_sandbox')),
  product_id         TEXT,
  trial_started_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  trial_ends_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '14 days'),
  current_period_end TIMESTAMPTZ,
  will_renew         BOOLEAN NOT NULL DEFAULT TRUE,
  original_transaction_id TEXT,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;

-- Users can strictly read and manage only their own subscription record
DROP POLICY IF EXISTS "user_subscriptions_select_own" ON public.user_subscriptions;
CREATE POLICY "user_subscriptions_select_own"
  ON public.user_subscriptions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_subscriptions_insert_own" ON public.user_subscriptions;
CREATE POLICY "user_subscriptions_insert_own"
  ON public.user_subscriptions
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_subscriptions_update_own" ON public.user_subscriptions;
CREATE POLICY "user_subscriptions_update_own"
  ON public.user_subscriptions
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE ON public.user_subscriptions TO authenticated;

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION public.touch_user_subscriptions_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_user_subscriptions_updated_at ON public.user_subscriptions;
CREATE TRIGGER trg_user_subscriptions_updated_at
  BEFORE UPDATE ON public.user_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_user_subscriptions_updated_at();

-- Helper RPC: idempotently ensure the current user has a subscription row (auto-starts 14-day free trial)
CREATE OR REPLACE FUNCTION public.ensure_user_subscription()
RETURNS public.user_subscriptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_row public.user_subscriptions;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  INSERT INTO public.user_subscriptions (user_id, status, plan_id, store, trial_started_at, trial_ends_at)
  VALUES (v_uid, 'trialing', 'annual', 'expo_sandbox', NOW(), NOW() + INTERVAL '14 days')
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_row
  FROM public.user_subscriptions
  WHERE user_id = v_uid;

  RETURN v_row;
END;
$$;

GRANT EXECUTE ON FUNCTION public.ensure_user_subscription() TO authenticated;
