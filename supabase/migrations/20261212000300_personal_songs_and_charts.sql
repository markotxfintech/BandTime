-- BandTime — Personal songs, band sharing & frozen band copies (SuBeato charts)
--
-- Mirrors the equipment ownership model:
--   * songs.ownership_type = 'personal' (owner_user_id, band_id NULL) | 'band' (band_id, owner_user_id NULL)
--   * song_band_access: the owner chooses which bands can see a personal song (like equipment_band_access)
--   * leaving a band auto-revokes sharing (handle_band_member_revoked)
-- Plus: a band admin can take a shared personal song into the band as a FROZEN COPY
-- (ownership 'band', source_song_id -> original). Band edits only touch the copy, never the original.
-- Setlists keep referencing (band_id, song_id), so only band songs (incl. copies) can be in setlists.
--
-- songs.chart holds the SuBeato chart JSON (sections → rows → bars → tokens).

-- =========================================================================
-- 1. Song ownership + chart columns
-- =========================================================================
CREATE TYPE public.song_ownership_type AS ENUM ('personal', 'band');

ALTER TABLE public.songs
  ADD COLUMN ownership_type public.song_ownership_type NOT NULL DEFAULT 'band',
  ADD COLUMN owner_user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  ADD COLUMN source_song_id uuid REFERENCES public.songs(id) ON DELETE SET NULL,
  ADD COLUMN copied_at timestamptz,
  ADD COLUMN chart jsonb;

ALTER TABLE public.songs ALTER COLUMN band_id DROP NOT NULL;

ALTER TABLE public.songs
  ADD CONSTRAINT songs_ownership_consistency CHECK (
    (ownership_type = 'personal' AND owner_user_id IS NOT NULL AND band_id IS NULL AND source_song_id IS NULL)
    OR (ownership_type = 'band' AND band_id IS NOT NULL AND owner_user_id IS NULL)
  ),
  ADD CONSTRAINT songs_chart_is_object CHECK (chart IS NULL OR jsonb_typeof(chart) = 'object');

CREATE INDEX idx_songs_owner_user
  ON public.songs (owner_user_id, lower(title))
  WHERE owner_user_id IS NOT NULL;

-- One frozen copy per (band, original)
CREATE UNIQUE INDEX uq_songs_band_copy
  ON public.songs (band_id, source_song_id)
  WHERE source_song_id IS NOT NULL;

-- =========================================================================
-- 2. Sharing personal songs with bands
-- =========================================================================
CREATE TABLE public.song_band_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  song_id uuid NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  band_id uuid NOT NULL REFERENCES public.bands(id) ON DELETE CASCADE,
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_song_band_access_active
  ON public.song_band_access (song_id, band_id)
  WHERE revoked_at IS NULL;

CREATE INDEX idx_song_band_access_band
  ON public.song_band_access (band_id, song_id)
  WHERE revoked_at IS NULL;

CREATE TRIGGER trg_song_band_access_updated_at
  BEFORE UPDATE ON public.song_band_access
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.song_band_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.song_band_access FORCE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.song_band_access TO authenticated;

-- =========================================================================
-- 3. Helpers (SECURITY DEFINER to avoid songs <-> access RLS recursion)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.is_personal_song_owner(p_song_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.songs s
    WHERE s.id = p_song_id
      AND s.ownership_type = 'personal'
      AND s.owner_user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_song_shared_with_my_band(p_song_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.song_band_access sba
    JOIN public.band_members bm ON bm.band_id = sba.band_id
    JOIN public.bands b ON b.id = sba.band_id
    WHERE sba.song_id = p_song_id
      AND sba.revoked_at IS NULL
      AND bm.user_id = auth.uid()
      AND bm.status = 'active'
      AND b.deleted_at IS NULL
  );
$$;

REVOKE ALL ON FUNCTION public.is_personal_song_owner(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_song_shared_with_my_band(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_personal_song_owner(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_song_shared_with_my_band(uuid) TO authenticated;

-- =========================================================================
-- 4. RLS — songs (existing band policies stay; personal ones added)
--    songs_select_member / songs_manage_admin already only match band_id IS NOT NULL.
-- =========================================================================
CREATE POLICY songs_select_personal_owner
  ON public.songs FOR SELECT TO authenticated
  USING (ownership_type = 'personal' AND owner_user_id = (SELECT auth.uid()));

CREATE POLICY songs_select_shared_with_band
  ON public.songs FOR SELECT TO authenticated
  USING (ownership_type = 'personal' AND (SELECT public.is_song_shared_with_my_band(id)));

CREATE POLICY songs_manage_personal_owner
  ON public.songs FOR ALL TO authenticated
  USING (ownership_type = 'personal' AND owner_user_id = (SELECT auth.uid()))
  WITH CHECK (ownership_type = 'personal' AND owner_user_id = (SELECT auth.uid()));

-- =========================================================================
-- 5. RLS — song_band_access
-- =========================================================================
CREATE POLICY song_band_access_select_owner_or_band
  ON public.song_band_access FOR SELECT TO authenticated
  USING (
    (SELECT public.is_personal_song_owner(song_id))
    OR (revoked_at IS NULL AND (SELECT public.is_band_member(band_id)))
  );

CREATE POLICY song_band_access_manage_owner
  ON public.song_band_access FOR ALL TO authenticated
  USING ((SELECT public.is_personal_song_owner(song_id)))
  WITH CHECK (
    (SELECT public.is_personal_song_owner(song_id))
    AND granted_by = (SELECT auth.uid())
    AND (SELECT public.is_band_member(band_id))
  );

-- Only the owner of a personal song can share it, and only with a band they actively belong to
CREATE OR REPLACE FUNCTION public.validate_song_band_access()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_song public.songs;
BEGIN
  SELECT * INTO v_song FROM public.songs WHERE id = NEW.song_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Song not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_song.ownership_type <> 'personal' OR v_song.owner_user_id IS DISTINCT FROM NEW.granted_by THEN
    RAISE EXCEPTION 'Only the owner of a personal song can share it with a band'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.band_members bm
    WHERE bm.band_id = NEW.band_id AND bm.user_id = NEW.granted_by AND bm.status = 'active'
  ) THEN
    RAISE EXCEPTION 'You must be an active member of a band to share songs with it'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_validate_song_band_access
  BEFORE INSERT ON public.song_band_access
  FOR EACH ROW EXECUTE FUNCTION public.validate_song_band_access();

-- =========================================================================
-- 6. Frozen band copy
--    Band admin takes a personal song shared with the band into the band repertoire.
--    Idempotent: returns the existing copy if the band already has one.
-- =========================================================================
CREATE OR REPLACE FUNCTION public.copy_song_to_band(p_song_id uuid, p_band_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_src public.songs;
  v_existing uuid;
  v_new uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_band_admin(p_band_id) THEN
    RAISE EXCEPTION 'Only band admins can add songs to the band repertoire'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_src FROM public.songs WHERE id = p_song_id;
  IF NOT FOUND OR v_src.ownership_type <> 'personal' THEN
    RAISE EXCEPTION 'Personal song not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.song_band_access sba
    WHERE sba.song_id = p_song_id AND sba.band_id = p_band_id AND sba.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'This song is not shared with the band'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT id INTO v_existing FROM public.songs
  WHERE band_id = p_band_id AND source_song_id = p_song_id;
  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  INSERT INTO public.songs (
    band_id, ownership_type, source_song_id, copied_at, created_by,
    title, rehearsal_status, artist, version_arrangement, duration_seconds,
    musical_key, tempo_bpm, time_signature, tuning, lead_vocal,
    lyrics_notes, chord_sheet, reference_links, chart
  )
  VALUES (
    p_band_id, 'band', v_src.id, now(), v_uid,
    v_src.title, 'new', v_src.artist, v_src.version_arrangement, v_src.duration_seconds,
    v_src.musical_key, v_src.tempo_bpm, v_src.time_signature, v_src.tuning, v_src.lead_vocal,
    v_src.lyrics_notes, v_src.chord_sheet, v_src.reference_links, v_src.chart
  )
  RETURNING id INTO v_new;

  RETURN v_new;
END;
$$;

REVOKE ALL ON FUNCTION public.copy_song_to_band(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.copy_song_to_band(uuid, uuid) TO authenticated;

-- =========================================================================
-- 7. Leaving a band auto-revokes song sharing (same place as equipment)
--    Existing frozen copies stay with the band (they belong to it and may be in setlists).
-- =========================================================================
CREATE OR REPLACE FUNCTION public.handle_band_member_revoked()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status <> 'active' THEN
    UPDATE public.user_preferences
    SET active_band_id = NULL
    WHERE user_id = NEW.user_id
      AND active_band_id = NEW.band_id;

    -- Deactivate open poll participations for revoked member
    UPDATE public.poll_participants pp
    SET is_active = false, is_required = false
    FROM public.polls p
    WHERE pp.poll_id = p.id
      AND pp.band_id = NEW.band_id
      AND pp.user_id = NEW.user_id
      AND pp.is_active = true
      AND p.status IN ('draft', 'open');

    -- Auto-revoke personal equipment sharing with the left/removed band (AC-16, AC-20)
    UPDATE public.equipment_band_access eba
    SET revoked_at = now()
    FROM public.equipment eq
    WHERE eba.equipment_id = eq.id
      AND eq.owner_user_id = NEW.user_id
      AND eba.band_id = NEW.band_id
      AND eba.revoked_at IS NULL;

    -- Auto-revoke personal song sharing with the left/removed band
    UPDATE public.song_band_access sba
    SET revoked_at = now()
    FROM public.songs s
    WHERE sba.song_id = s.id
      AND s.owner_user_id = NEW.user_id
      AND sba.band_id = NEW.band_id
      AND sba.revoked_at IS NULL;

    -- Recalculate user conflicts immediately
    PERFORM public._recalculate_user_conflicts_internal(NEW.user_id);
  END IF;
  RETURN NEW;
END;
$$;
