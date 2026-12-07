-- Allow publishing scheduling polls (`date_time`, `event_option`) with 1 or more date options.
-- Non-scheduling choice polls (location, general, song_selection) still require at least 2 options.

BEGIN;

CREATE OR REPLACE FUNCTION public.prevent_publish_poll_without_two_options()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_option_count integer;
  v_missing_time_count integer;
  v_min_options integer;
BEGIN
  IF OLD.status = 'draft' AND NEW.status = 'open' THEN
    SELECT count(*)::int,
           count(*) FILTER (WHERE start_at IS NULL OR end_at IS NULL)::int
    INTO v_option_count, v_missing_time_count
    FROM public.poll_options
    WHERE poll_id = NEW.id;

    v_min_options := CASE
      WHEN NEW.poll_type IN ('date_time', 'event_option') THEN 1
      ELSE 2
    END;

    IF v_option_count < v_min_options THEN
      IF v_min_options = 1 THEN
        RAISE EXCEPTION 'A date poll must have at least 1 date option before publishing'
          USING ERRCODE = 'check_violation';
      ELSE
        RAISE EXCEPTION 'A poll must have at least 2 options before publishing'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    IF NEW.poll_type IN ('date_time', 'event_option') AND v_missing_time_count > 0 THEN
      RAISE EXCEPTION 'Scheduling poll options must specify start_at and end_at'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;
