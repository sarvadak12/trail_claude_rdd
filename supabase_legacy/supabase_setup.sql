-- ============================================================================
-- ROADWATCH: SUPABASE POSTGRESQL + POSTGIS DATABASE SCHEMA  (v2, fixed)
-- ============================================================================
-- Run in Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Safe to run more than once, and safe to run on top of the old version of
-- this file (it adds/relaxes columns instead of failing).
--
-- After running, make yourself an admin (SQL editor runs as postgres, so the
-- role guard trigger lets this through):
--   UPDATE public.profiles SET role = 'admin' WHERE id = (SELECT id FROM auth.users WHERE email = 'you@example.com');
-- ============================================================================

-- 1. PostGIS --------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS postgis;

-- 2. Helper: keep updated_at fresh ----------------------------------------
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

-- 3. Profiles -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  full_name TEXT,
  avatar_url TEXT,
  reputation_score INT DEFAULT 100,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user';
DO $$ BEGIN
  ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check CHECK (role IN ('user', 'admin'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DROP TRIGGER IF EXISTS profiles_touch ON public.profiles;
CREATE TRIGGER profiles_touch BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Admin check used by the RLS policies below. SECURITY DEFINER so it can read
-- profiles without triggering RLS recursion.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin');
$$;

-- Stop users promoting themselves to admin through the "update own profile" policy.
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an admin can change a role';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS profiles_protect_role ON public.profiles;
CREATE TRIGGER profiles_protect_role BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role();

-- Auto-create a profile row whenever someone signs up (the old file never did this,
-- which broke every foreign key pointing at profiles).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'),
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Backfill profiles for users who signed up before the trigger existed.
INSERT INTO public.profiles (id, email, full_name)
SELECT u.id, u.email, COALESCE(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name')
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- 4. Road Areas -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.road_areas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  centre_location GEOMETRY(Point, 4326) NOT NULL,
  grouping_radius_meters FLOAT DEFAULT 75.0,
  road_name TEXT NOT NULL,
  city TEXT DEFAULT 'Unknown City',
  current_quality_score FLOAT DEFAULT 100.0,
  previous_quality_score FLOAT DEFAULT 100.0,
  condition_label TEXT DEFAULT 'Good',            -- 'Good', 'Better', 'Poor', 'Critical'
  trend_status TEXT DEFAULT 'Insufficient data',  -- 'Improving', 'Stable', 'Deteriorating', 'Insufficient data'
  first_observed_date TIMESTAMPTZ DEFAULT NOW(),
  latest_observed_date TIMESTAMPTZ DEFAULT NOW(),
  report_count INT DEFAULT 0,
  contributor_count INT DEFAULT 0,
  is_public BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS road_areas_spatial_idx ON public.road_areas USING GIST (centre_location);
DROP TRIGGER IF EXISTS road_areas_touch ON public.road_areas;
CREATE TRIGGER road_areas_touch BEFORE UPDATE ON public.road_areas
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 5. Road Reports ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.road_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  road_area_id UUID REFERENCES public.road_areas(id) ON DELETE SET NULL,
  image_url TEXT,
  annotated_image_url TEXT,
  image_hash TEXT,
  latitude FLOAT,
  longitude FLOAT,
  location_geom GEOMETRY(Point, 4326),
  location_source TEXT DEFAULT 'manual_location',  -- 'browser_gps', 'exif_gps', 'manual_location', 'location_unavailable'
  location_accuracy_meters FLOAT,
  authenticity_status TEXT DEFAULT 'manual_unverified', -- 'verified_gps', 'exif_unverified', 'manual_unverified', 'no_location'
  image_quality_score FLOAT DEFAULT 85.0,
  road_quality_score FLOAT,
  quality_category TEXT,                           -- 'Good', 'Better', 'Poor', 'Critical'
  processing_status TEXT DEFAULT 'completed',      -- 'pending', 'completed', 'failed'
  model_version TEXT DEFAULT 'YOLOv8s-RDD2022-v8.1',
  scoring_version TEXT DEFAULT 'PCI-v1.0',
  is_public BOOLEAN DEFAULT TRUE,
  capture_time TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Columns the frontend (services/api.js) actually reads and writes:
ALTER TABLE public.road_reports ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE public.road_reports ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.road_reports ADD COLUMN IF NOT EXISTS location TEXT;
ALTER TABLE public.road_reports ADD COLUMN IF NOT EXISTS damage_type TEXT;
ALTER TABLE public.road_reports ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE public.road_reports ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'open'; -- 'open', 'in_progress', 'resolved', 'closed'
ALTER TABLE public.road_reports ADD COLUMN IF NOT EXISTS confidence FLOAT;
ALTER TABLE public.road_reports ADD COLUMN IF NOT EXISTS detections JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.road_reports ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Logged-in users get their id filled in automatically; anonymous reports stay NULL.
ALTER TABLE public.road_reports ALTER COLUMN user_id SET DEFAULT auth.uid();

-- Relax columns the simple report form cannot supply (needed when upgrading an old DB).
ALTER TABLE public.road_reports ALTER COLUMN image_url DROP NOT NULL;
ALTER TABLE public.road_reports ALTER COLUMN image_hash DROP NOT NULL;
ALTER TABLE public.road_reports ALTER COLUMN latitude DROP NOT NULL;
ALTER TABLE public.road_reports ALTER COLUMN longitude DROP NOT NULL;
ALTER TABLE public.road_reports ALTER COLUMN location_geom DROP NOT NULL;
ALTER TABLE public.road_reports ALTER COLUMN location_source DROP NOT NULL;
ALTER TABLE public.road_reports ALTER COLUMN road_quality_score DROP NOT NULL;
ALTER TABLE public.road_reports ALTER COLUMN quality_category DROP NOT NULL;
ALTER TABLE public.road_reports ALTER COLUMN location_source SET DEFAULT 'manual_location';
ALTER TABLE public.road_reports ALTER COLUMN authenticity_status SET DEFAULT 'manual_unverified';

-- Build the PostGIS point from latitude/longitude so the client never has to.
CREATE OR REPLACE FUNCTION public.set_report_geom()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.latitude IS NOT NULL AND NEW.longitude IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      NEW.location_geom := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326);
    ELSIF NEW.latitude IS DISTINCT FROM OLD.latitude OR NEW.longitude IS DISTINCT FROM OLD.longitude THEN
      NEW.location_geom := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS road_reports_geom ON public.road_reports;
CREATE TRIGGER road_reports_geom BEFORE INSERT OR UPDATE ON public.road_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_report_geom();
DROP TRIGGER IF EXISTS road_reports_touch ON public.road_reports;
CREATE TRIGGER road_reports_touch BEFORE UPDATE ON public.road_reports
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE INDEX IF NOT EXISTS road_reports_spatial_idx ON public.road_reports USING GIST (location_geom);
CREATE INDEX IF NOT EXISTS road_reports_created_idx ON public.road_reports (created_at DESC);
CREATE INDEX IF NOT EXISTS road_reports_status_idx ON public.road_reports (status);
CREATE INDEX IF NOT EXISTS road_reports_damage_idx ON public.road_reports (damage_type);
CREATE INDEX IF NOT EXISTS road_reports_user_idx ON public.road_reports (user_id);

-- 6. Damage Detections ----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.damage_detections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID REFERENCES public.road_reports(id) ON DELETE CASCADE,
  damage_type TEXT NOT NULL,
  confidence FLOAT NOT NULL,
  severity TEXT NOT NULL,                  -- 'low', 'medium', 'high'
  affected_area_ratio FLOAT DEFAULT 0.0,
  bbox JSONB NOT NULL,                     -- [x, y, width, height] normalized
  mask_polygon JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS damage_detections_report_idx ON public.damage_detections (report_id);

-- 7. Quality History ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.quality_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  road_area_id UUID REFERENCES public.road_areas(id) ON DELETE CASCADE,
  report_id UUID REFERENCES public.road_reports(id) ON DELETE CASCADE,
  quality_score FLOAT NOT NULL,
  quality_category TEXT NOT NULL,
  condition_label TEXT NOT NULL,
  map_color TEXT NOT NULL,
  report_date TIMESTAMPTZ DEFAULT NOW(),
  damage_summary JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS quality_history_area_idx ON public.quality_history (road_area_id, report_date);

-- 8. Verification Votes ---------------------------------------------------
CREATE TABLE IF NOT EXISTS public.verification_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID REFERENCES public.road_reports(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  vote_type TEXT NOT NULL,                 -- 'confirm_true', 'dispute_false'
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(report_id, user_id)
);
DO $$ BEGIN
  ALTER TABLE public.verification_votes ADD CONSTRAINT verification_votes_type_check
    CHECK (vote_type IN ('confirm_true', 'dispute_false'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 9. Comments -------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID REFERENCES public.road_reports(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. Notifications (was missing; services/api.js queries it) ---------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'Update',
  message TEXT,
  type TEXT,
  link TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON public.notifications (user_id, created_at DESC);

-- 11. Model Versions ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.model_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  version_name TEXT NOT NULL UNIQUE,
  model_file_ref TEXT,
  dataset_name TEXT DEFAULT 'RDD2022-India',
  map_50 FLOAT DEFAULT 66.18,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
INSERT INTO public.model_versions (version_name, dataset_name, map_50, is_active)
VALUES ('YOLOv8s-RDD2022-v8.1', 'Global Road Damage Detection RDD2022 (India)', 66.18, TRUE)
ON CONFLICT (version_name) DO NOTHING;

-- 12. Audit Logs ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  user_id UUID,
  details JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- ROW LEVEL SECURITY
-- ============================================================================
-- Note: your FastAPI backend should use the Supabase *service role* key if it
-- ever writes to these tables; the service role bypasses RLS.
ALTER TABLE public.profiles           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.road_areas         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.road_reports       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.damage_detections  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quality_history    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.model_versions     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs         ENABLE ROW LEVEL SECURITY;

-- Drop every policy name used by the old and new versions so reruns never fail.
DROP POLICY IF EXISTS "Profiles are viewable by everyone" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can view own profile, admins view all" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;

DROP POLICY IF EXISTS "Public read access for road_areas" ON public.road_areas;
DROP POLICY IF EXISTS "Authenticated users can insert road areas" ON public.road_areas;
DROP POLICY IF EXISTS "Authenticated users can update road areas" ON public.road_areas;
DROP POLICY IF EXISTS "Admins can update road areas" ON public.road_areas;
DROP POLICY IF EXISTS "Admins can delete road areas" ON public.road_areas;

DROP POLICY IF EXISTS "Public read access for road_reports" ON public.road_reports;
DROP POLICY IF EXISTS "Users can insert own reports" ON public.road_reports;
DROP POLICY IF EXISTS "Anyone can submit a report" ON public.road_reports;
DROP POLICY IF EXISTS "Owners and admins can update reports" ON public.road_reports;
DROP POLICY IF EXISTS "Owners and admins can delete reports" ON public.road_reports;

DROP POLICY IF EXISTS "Public read access for damage_detections" ON public.damage_detections;
DROP POLICY IF EXISTS "System can insert damage_detections" ON public.damage_detections;
DROP POLICY IF EXISTS "Report owners and admins can insert damage_detections" ON public.damage_detections;

DROP POLICY IF EXISTS "Public read access for quality_history" ON public.quality_history;
DROP POLICY IF EXISTS "System can insert quality_history" ON public.quality_history;
DROP POLICY IF EXISTS "Admins can insert quality_history" ON public.quality_history;

DROP POLICY IF EXISTS "Public read verification_votes" ON public.verification_votes;
DROP POLICY IF EXISTS "Users can cast one vote per report" ON public.verification_votes;
DROP POLICY IF EXISTS "Users can change own vote" ON public.verification_votes;
DROP POLICY IF EXISTS "Users can delete own vote" ON public.verification_votes;

DROP POLICY IF EXISTS "Public read comments" ON public.comments;
DROP POLICY IF EXISTS "Users can post comments" ON public.comments;
DROP POLICY IF EXISTS "Users can edit own comments" ON public.comments;
DROP POLICY IF EXISTS "Users can delete own comments" ON public.comments;

DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users mark own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Admins create notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users delete own notifications" ON public.notifications;

DROP POLICY IF EXISTS "Public read model_versions" ON public.model_versions;
DROP POLICY IF EXISTS "Admins read audit_logs" ON public.audit_logs;

-- Profiles: a user sees their own row, admins see all (emails live here, so it is
-- not public). Public-safe fields are exposed through the view below.
CREATE POLICY "Users can view own profile, admins view all" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_admin());
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE USING (auth.uid() = id OR public.is_admin());
CREATE POLICY "Users can insert own profile" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id);

CREATE OR REPLACE VIEW public.public_profiles AS
  SELECT id, full_name, avatar_url, reputation_score FROM public.profiles;
GRANT SELECT ON public.public_profiles TO anon, authenticated;

-- Road areas: public read, admin write (the backend service role bypasses RLS).
CREATE POLICY "Public read access for road_areas" ON public.road_areas
  FOR SELECT USING (is_public = TRUE OR public.is_admin());
CREATE POLICY "Authenticated users can insert road areas" ON public.road_areas
  FOR INSERT WITH CHECK (auth.role() = 'authenticated');
CREATE POLICY "Admins can update road areas" ON public.road_areas
  FOR UPDATE USING (public.is_admin());
CREATE POLICY "Admins can delete road areas" ON public.road_areas
  FOR DELETE USING (public.is_admin());

-- Road reports: public read; anyone (even logged-out) can submit via the report form;
-- owners and admins can edit/delete.
CREATE POLICY "Public read access for road_reports" ON public.road_reports
  FOR SELECT USING (is_public = TRUE OR user_id = auth.uid() OR public.is_admin());
CREATE POLICY "Anyone can submit a report" ON public.road_reports
  FOR INSERT WITH CHECK (user_id IS NULL OR user_id = auth.uid());
CREATE POLICY "Owners and admins can update reports" ON public.road_reports
  FOR UPDATE USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "Owners and admins can delete reports" ON public.road_reports
  FOR DELETE USING (user_id = auth.uid() OR public.is_admin());

-- Damage detections: public read; only the report owner or an admin can add rows.
CREATE POLICY "Public read access for damage_detections" ON public.damage_detections
  FOR SELECT USING (TRUE);
CREATE POLICY "Report owners and admins can insert damage_detections" ON public.damage_detections
  FOR INSERT WITH CHECK (
    public.is_admin() OR EXISTS (
      SELECT 1 FROM public.road_reports r WHERE r.id = report_id AND r.user_id = auth.uid()
    )
  );

-- Quality history: public read; writes by admin or the backend service role.
CREATE POLICY "Public read access for quality_history" ON public.quality_history
  FOR SELECT USING (TRUE);
CREATE POLICY "Admins can insert quality_history" ON public.quality_history
  FOR INSERT WITH CHECK (public.is_admin());

-- Votes: public read; one vote per user per report (UNIQUE), change/delete own.
CREATE POLICY "Public read verification_votes" ON public.verification_votes
  FOR SELECT USING (TRUE);
CREATE POLICY "Users can cast one vote per report" ON public.verification_votes
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can change own vote" ON public.verification_votes
  FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own vote" ON public.verification_votes
  FOR DELETE USING (auth.uid() = user_id);

-- Comments: public read; users post, edit and delete their own.
CREATE POLICY "Public read comments" ON public.comments
  FOR SELECT USING (TRUE);
CREATE POLICY "Users can post comments" ON public.comments
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can edit own comments" ON public.comments
  FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own comments" ON public.comments
  FOR DELETE USING (auth.uid() = user_id OR public.is_admin());

-- Notifications: users read/mark/delete their own; admins can create for anyone.
CREATE POLICY "Users read own notifications" ON public.notifications
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "Users mark own notifications" ON public.notifications
  FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "Admins create notifications" ON public.notifications
  FOR INSERT WITH CHECK (public.is_admin());
CREATE POLICY "Users delete own notifications" ON public.notifications
  FOR DELETE USING (user_id = auth.uid());

-- Model versions: public read only. Audit logs: admin read only (service role writes).
CREATE POLICY "Public read model_versions" ON public.model_versions
  FOR SELECT USING (TRUE);
CREATE POLICY "Admins read audit_logs" ON public.audit_logs
  FOR SELECT USING (public.is_admin());

-- ============================================================================
-- STORAGE: road-images bucket
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('road-images', 'road-images', TRUE, 8388608,
        ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic'])
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Anyone can view road images" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload road images" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can upload report images" ON storage.objects;
DROP POLICY IF EXISTS "Admins can delete road images" ON storage.objects;

CREATE POLICY "Anyone can view road images" ON storage.objects
  FOR SELECT USING (bucket_id = 'road-images');
-- The public report form lets logged-out visitors attach a photo, so uploads are
-- allowed for anon + authenticated, but only into the reports/ folder.
CREATE POLICY "Anyone can upload report images" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'road-images' AND (storage.foldername(name))[1] = 'reports'
  );
CREATE POLICY "Admins can delete road images" ON storage.objects
  FOR DELETE USING (bucket_id = 'road-images' AND public.is_admin());

-- ============================================================================
-- Tell the API (PostgREST) to reload its schema cache so the new tables are
-- visible immediately. This fixes: "Could not find the table 'public.road_reports'
-- in the schema cache".
-- ============================================================================
NOTIFY pgrst, 'reload schema';

-- Quick check - should return 'road_reports' (not NULL):
SELECT to_regclass('public.road_reports') AS road_reports_table;