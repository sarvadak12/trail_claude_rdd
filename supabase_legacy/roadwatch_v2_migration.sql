-- ============================================================================
-- ROADWATCH v2 MIGRATION  (run AFTER supabase_setup.sql and
--                          roadwatch_per_road_migration.sql)
-- ============================================================================
-- Supabase Dashboard -> SQL Editor -> New Query -> paste -> Run.
-- Additive and safe to re-run. No reports are deleted.
--
-- What it does:
--   1. Renames the quality category "Better" to "Fair" (matches scoring RCI-v2).
--   2. find_or_create_road_area() no longer changes report_count. Before, the
--      count went up when the area was LOOKED UP, so a failed save still
--      counted. Counts are now kept correct by a trigger (step 4).
--   3. Removes the policy that let ANY signed-in user update ANY column of ANY
--      road area (e.g. rename roads). Only admins can update road areas again;
--      the stats are maintained by SECURITY DEFINER triggers instead.
--   4. Trigger on road_reports keeps each road area's statistics correct:
--      report_count, contributor_count, first/latest observed date,
--      current & previous quality score, condition label and trend
--      (Improving / Stable / Deteriorating / Insufficient data).
--   5. Trigger fills quality_history (one row per scored report on a road),
--      which was never written before, and backfills it for existing reports.
-- ============================================================================


-- 1. "Better" -> "Fair" ------------------------------------------------------
UPDATE public.road_reports   SET quality_category = 'Fair' WHERE quality_category = 'Better';
UPDATE public.road_areas     SET condition_label  = 'Fair' WHERE condition_label  = 'Better';
UPDATE public.quality_history SET quality_category = 'Fair' WHERE quality_category = 'Better';
UPDATE public.quality_history SET condition_label  = 'Fair' WHERE condition_label  = 'Better';


-- Shared helpers: MUST match backend/scoring.py CATEGORIES --------------------
CREATE OR REPLACE FUNCTION public.rw_category(p_score float8)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_score IS NULL THEN NULL
    WHEN p_score >= 80 THEN 'Good'
    WHEN p_score >= 60 THEN 'Fair'
    WHEN p_score >= 40 THEN 'Poor'
    ELSE 'Critical'
  END;
$$;

CREATE OR REPLACE FUNCTION public.rw_color(p_score float8)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_score IS NULL THEN '#94a3b8'
    WHEN p_score >= 80 THEN '#22c55e'
    WHEN p_score >= 60 THEN '#eab308'
    WHEN p_score >= 40 THEN '#f97316'
    ELSE '#ef4444'
  END;
$$;


-- 2. find_or_create_road_area: find/create only, no counting ------------------
CREATE OR REPLACE FUNCTION public.find_or_create_road_area(
  p_lat        float8,
  p_lng        float8,
  p_road_name  text DEFAULT 'Unknown Road',
  p_city       text DEFAULT 'Unknown City'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_area_id uuid;
  v_point   geometry(Point, 4326);
BEGIN
  IF p_lat IS NULL OR p_lng IS NULL
     OR (p_lat = 0 AND p_lng = 0)
     OR p_lat < -90 OR p_lat > 90
     OR p_lng < -180 OR p_lng > 180
  THEN
    RETURN NULL;
  END IF;

  v_point := ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326);

  SELECT id INTO v_area_id
  FROM public.road_areas
  WHERE ST_DWithin(centre_location::geography, v_point::geography,
                   COALESCE(grouping_radius_meters, 75.0))
  ORDER BY ST_Distance(centre_location::geography, v_point::geography)
  LIMIT 1;

  IF v_area_id IS NOT NULL THEN
    RETURN v_area_id;
  END IF;

  INSERT INTO public.road_areas (centre_location, road_name, city, report_count,
                                 first_observed_date, latest_observed_date)
  VALUES (v_point,
          COALESCE(NULLIF(trim(p_road_name), ''), 'Unknown Road'),
          COALESCE(NULLIF(trim(p_city), ''), 'Unknown City'),
          0, NOW(), NOW())
  RETURNING id INTO v_area_id;

  RETURN v_area_id;
END;
$$;

-- Only signed-in users save analysed reports, so anon no longer needs this.
REVOKE EXECUTE ON FUNCTION public.find_or_create_road_area(float8, float8, text, text) FROM anon, public;
GRANT  EXECUTE ON FUNCTION public.find_or_create_road_area(float8, float8, text, text) TO authenticated;


-- 3. Close the "any user can edit any road area" hole -------------------------
DROP POLICY IF EXISTS "Authenticated users can update road_areas stats" ON public.road_areas;
-- ("Admins can update road areas" from supabase_setup.sql stays in place.)


-- 4. Road-area statistics, recomputed from the reports themselves -------------
CREATE OR REPLACE FUNCTION public.refresh_road_area_stats(p_area_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current  float8;
  v_previous float8;
  v_baseline float8;
  v_scored   int;
  v_trend    text;
BEGIN
  IF p_area_id IS NULL THEN RETURN; END IF;

  -- latest score, previous score, and the average of up to 3 scores before the latest
  SELECT
    (array_agg(road_quality_score ORDER BY created_at DESC))[1],
    (array_agg(road_quality_score ORDER BY created_at DESC))[2],
    count(*)
  INTO v_current, v_previous, v_scored
  FROM public.road_reports
  WHERE road_area_id = p_area_id AND road_quality_score IS NOT NULL;

  SELECT avg(s) INTO v_baseline FROM (
    SELECT road_quality_score AS s
    FROM public.road_reports
    WHERE road_area_id = p_area_id AND road_quality_score IS NOT NULL
    ORDER BY created_at DESC
    OFFSET 1 LIMIT 3
  ) t;

  -- Trend: latest score vs. the average of the previous (up to 3) scores.
  -- A change of 5 points or less is treated as noise ("Stable").
  v_trend := CASE
    WHEN v_scored < 2 OR v_baseline IS NULL THEN 'Insufficient data'
    WHEN v_current - v_baseline < -5 THEN 'Deteriorating'
    WHEN v_current - v_baseline >  5 THEN 'Improving'
    ELSE 'Stable'
  END;

  UPDATE public.road_areas a SET
    report_count           = s.n,
    contributor_count      = s.contributors,
    first_observed_date    = COALESCE(s.first_seen, a.first_observed_date),
    latest_observed_date   = COALESCE(s.last_seen,  a.latest_observed_date),
    current_quality_score  = COALESCE(v_current, 100.0),
    previous_quality_score = COALESCE(v_previous, v_current, 100.0),
    condition_label        = COALESCE(public.rw_category(v_current), 'Good'),
    trend_status           = v_trend
  FROM (
    SELECT count(*)                AS n,
           count(DISTINCT user_id) AS contributors,
           min(created_at)         AS first_seen,
           max(created_at)         AS last_seen
    FROM public.road_reports
    WHERE road_area_id = p_area_id
  ) s
  WHERE a.id = p_area_id;
END;
$$;


-- 5. Trigger: keep stats + quality_history in step with road_reports ---------
CREATE OR REPLACE FUNCTION public.road_reports_after_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    -- one quality_history row per scored report on a road (re-written on update)
    DELETE FROM public.quality_history WHERE report_id = NEW.id;
    IF NEW.road_area_id IS NOT NULL AND NEW.road_quality_score IS NOT NULL THEN
      INSERT INTO public.quality_history (road_area_id, report_id, quality_score,
                                          quality_category, condition_label, map_color,
                                          report_date, damage_summary)
      VALUES (NEW.road_area_id, NEW.id, NEW.road_quality_score,
              COALESCE(NEW.quality_category, public.rw_category(NEW.road_quality_score)),
              public.rw_category(NEW.road_quality_score),
              public.rw_color(NEW.road_quality_score),
              NEW.created_at, NEW.detections);
    END IF;
    PERFORM public.refresh_road_area_stats(NEW.road_area_id);
  END IF;

  IF TG_OP = 'DELETE' THEN
    PERFORM public.refresh_road_area_stats(OLD.road_area_id);
  ELSIF TG_OP = 'UPDATE' AND OLD.road_area_id IS DISTINCT FROM NEW.road_area_id THEN
    PERFORM public.refresh_road_area_stats(OLD.road_area_id);   -- moved roads
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS road_reports_stats ON public.road_reports;
CREATE TRIGGER road_reports_stats
  AFTER INSERT OR DELETE OR UPDATE OF road_area_id, road_quality_score, quality_category
  ON public.road_reports
  FOR EACH ROW EXECUTE FUNCTION public.road_reports_after_change();


-- 6. Backfill: quality_history for existing reports, then fix every area ------
INSERT INTO public.quality_history (road_area_id, report_id, quality_score, quality_category,
                                    condition_label, map_color, report_date, damage_summary)
SELECT r.road_area_id, r.id, r.road_quality_score,
       COALESCE(r.quality_category, public.rw_category(r.road_quality_score)),
       public.rw_category(r.road_quality_score),
       public.rw_color(r.road_quality_score),
       r.created_at, r.detections
FROM public.road_reports r
WHERE r.road_area_id IS NOT NULL
  AND r.road_quality_score IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.quality_history h WHERE h.report_id = r.id);

DO $$
DECLARE a RECORD;
BEGIN
  FOR a IN SELECT id FROM public.road_areas LOOP
    PERFORM public.refresh_road_area_stats(a.id);
  END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';

-- Check: each road area with its real report count and trend.
SELECT road_name, report_count, current_quality_score, condition_label, trend_status
FROM public.road_areas
ORDER BY latest_observed_date DESC
LIMIT 20;
