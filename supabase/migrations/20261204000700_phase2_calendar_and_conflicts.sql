-- BandTime Phase 2 — Migration 0007: Personal Calendar Events & Cross-Band User Conflicts

-- =========================================================================
-- 1. Personal Calendar Events (Strictly Private to Owner)
-- =========================================================================
CREATE TABLE public.personal_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  category public.personal_event_category NOT NULL DEFAULT 'personal',
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  time_zone text NOT NULL DEFAULT 'UTC',
  is_busy boolean NOT NULL DEFAULT true,
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_at > start_at)
);

CREATE INDEX idx_personal_events_user_time
  ON public.personal_events (user_id, start_at, end_at);

CREATE TRIGGER trg_personal_events_updated_at
  BEFORE UPDATE ON public.personal_events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================================
-- 2. Persisted User Schedule Conflicts (Strictly Private to Owner)
-- =========================================================================
CREATE TABLE public.user_conflicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conflict_kind public.conflict_kind NOT NULL,
  severity public.conflict_severity NOT NULL,
  item_a_type public.schedule_item_type NOT NULL,
  item_a_id uuid NOT NULL,
  item_b_type public.schedule_item_type NOT NULL,
  item_b_id uuid NOT NULL,
  overlap_start_at timestamptz,
  overlap_end_at timestamptz,
  gap_minutes integer CHECK (gap_minutes IS NULL OR gap_minutes >= 0),
  fingerprint text NOT NULL,
  notified_severity public.conflict_severity,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Canonical ordering prevents duplicate (A,B) and (B,A) rows
  CHECK (
    (item_a_type::text < item_b_type::text)
    OR (item_a_type = item_b_type AND item_a_id < item_b_id)
  ),
  UNIQUE (user_id, item_a_type, item_a_id, item_b_type, item_b_id)
);

CREATE INDEX idx_user_conflicts_user_severity
  ON public.user_conflicts (user_id, severity, updated_at DESC);

CREATE TRIGGER trg_user_conflicts_updated_at
  BEFORE UPDATE ON public.user_conflicts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
