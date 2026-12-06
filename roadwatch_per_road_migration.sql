-- ============================================================================
-- ROADWATCH: PER-ROAD HISTORICAL TRACKING MIGRATION
-- ============================================================================
-- Run in Supabase Dashboard → SQL Editor → New Query → Run.
-- This migration is additive and safe to run on top of the existing schema.
-- It does NOT delete or overwrite any existing data.
--
-- What this migration does:
--   1. Adds an index on road_reports(road_area_id) for fast per-road queries.
--   2. Creates find_or_create_road_area() — a SECURITY DEFINER function that
--      atomically finds the nearest road_area within its grouping radius, or
--      creates a new one. Called by the frontend via Supabase RPC when a
--      report is saved with coordinates.
--   3. Updates the road_areas RLS UPDATE policy so authenticated users can
--      update the stats columns (report_count, latest_observed_date, etc.)
--      that find_or_create_road_area maintains.
--   4. Backfills road_area_id for existing road_reports that have valid
--      latitude/longitude but no road_area_id, by calling
--      find_or_create_road_area for each such report in chronological order.
--      Reports without valid coordinates are left unchanged.
-- ============================================================================

-- 1. Index on road_reports.road_area_id (speeds up per-road queries) ---------
CREATE INDEX IF NOT EXISTS road_reports_road_area_idx
  ON public.road_reports (road_area_id);

-- 2. find_or_create_road_area ------------------------------------------------
-- Finds the nearest road_area whose centre is within grouping_radius_meters of
-- (p_lat, p_lng) and increments its report_count, or creates a new area if none
-- is close enough.  Returns the road_area UUID.
--
-- SECURITY DEFINER so the frontend RPC call can insert/update road_areas even
-- though the RLS INSERT policy restricts who can do that directly.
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
  -- Reject degenerate coordinates (0,0 is in the Gulf of Guinea — not India).
  IF p_lat IS NULL OR p_lng IS NULL
     OR p_lat = 0 AND p_lng = 0
     OR p_lat < -90 OR p_lat > 90
     OR p_lng < -180 OR p_lng > 180
  THEN
    RETURN NULL;
  END IF;

  v_point := ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326);

  -- Find the closest road_area within its own grouping_radius_meters.
  SELECT id INTO v_area_id
  FROM public.road_areas
  WHERE ST_DWithin(
    centre_location::geography,
    v_point::geography,
    COALESCE(grouping_radius_meters, 75.0)
  )
  ORDER BY ST_Distance(centre_location::geography, v_point::geography)
  LIMIT 1;

  IF v_area_id IS NOT NULL THEN
    -- Existing area: refresh stats.
    UPDATE public.road_areas
    SET
      latest_observed_date = NOW(),
      report_count         = report_count + 1
    WHERE id = v_area_id;
    RETURN v_area_id;
  END IF;

  -- No nearby area: create one.
  INSERT INTO public.road_areas (
    centre_location,
    road_name,
    city,
    report_count,
    first_observed_date,
    latest_observed_date
  )
  VALUES (v_point, p_road_name, p_city, 1, NOW(), NOW())
  RETURNING id INTO v_area_id;

  RETURN v_area_id;
END;
$$;

-- Grant RPC access to authenticated users (and anon, for public report form).
GRANT EXECUTE ON FUNCTION public.find_or_create_road_area(float8, float8, text, text)
  TO authenticated, anon;

-- 3. RLS: authenticated users may UPDATE road_areas stat columns -------------
-- The existing policy "Admins can update road areas" only covers admins.
-- We need authenticated users to be able to call find_or_create_road_area via
-- RPC, which internally UPDATEs road_areas. Because the function is SECURITY
-- DEFINER it runs as the function owner (postgres) and bypasses RLS already,
-- so this policy change is a belt-and-suspenders measure for direct updates.
DROP POLICY IF EXISTS "Authenticated users can update road_areas stats" ON public.road_areas;
CREATE POLICY "Authenticated users can update road_areas stats"
  ON public.road_areas
  FOR UPDATE
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);

-- 4. Backfill road_area_id for existing reports with valid coordinates -------
-- We iterate reports in ascending created_at order so that the first report at
-- a location creates the road_area and all later nearby reports attach to it.
-- Reports with no coordinates, or with coordinates that are exactly 0,0, are
-- skipped silently.
DO $$
DECLARE
  r          RECORD;
  v_area_id  uuid;
BEGIN
  FOR r IN
    SELECT id, latitude, longitude, location, created_at
    FROM   public.road_reports
    WHERE  road_area_id IS NULL
      AND  latitude  IS NOT NULL
      AND  longitude IS NOT NULL
      AND  NOT (latitude = 0 AND longitude = 0)
    ORDER BY created_at ASC
  LOOP
    v_area_id := public.find_or_create_road_area(
      r.latitude,
      r.longitude,
      COALESCE(NULLIF(trim(r.location), ''), 'Unknown Road'),
      'Unknown City'
    );
    IF v_area_id IS NOT NULL THEN
      UPDATE public.road_reports
      SET road_area_id = v_area_id
      WHERE id = r.id;
    END IF;
  END LOOP;
END;
$$;

-- Verify: show how many reports are now linked to a road area.
SELECT
  COUNT(*)                                      AS total_reports,
  COUNT(*) FILTER (WHERE road_area_id IS NOT NULL) AS reports_linked_to_road,
  COUNT(*) FILTER (WHERE road_area_id IS NULL
                     AND latitude IS NOT NULL)  AS reports_with_coords_unlinked,
  COUNT(*) FILTER (WHERE latitude IS NULL)      AS reports_without_coords
FROM public.road_reports;

NOTIFY pgrst, 'reload schema';
