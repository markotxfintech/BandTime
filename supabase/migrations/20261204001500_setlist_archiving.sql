-- Phase 4 enhancement: Setlist archiving (swipe left-to-right to archive/restore)
ALTER TABLE public.setlists
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_setlists_band_archived
  ON public.setlists (band_id, archived_at, updated_at DESC);
