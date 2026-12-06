-- OPTIONAL. Not required for the Upload / Road History feature to work.
-- Today damage_detections is readable by everyone, so the detection rows (type, confidence, box)
-- of a PRIVATE report are visible through the API even though the report itself is not.
-- This makes detections follow their report's visibility. Side effect: logged-out visitors'
-- home-page counts (potholes, cracks) then only include public reports.
DROP POLICY IF EXISTS "Public read access for damage_detections" ON public.damage_detections;
DROP POLICY IF EXISTS "Detections follow report visibility" ON public.damage_detections;
CREATE POLICY "Detections follow report visibility" ON public.damage_detections
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.road_reports r
      WHERE r.id = report_id AND (r.is_public = TRUE OR r.user_id = auth.uid() OR public.is_admin())
    )
  );
NOTIFY pgrst, 'reload schema';
