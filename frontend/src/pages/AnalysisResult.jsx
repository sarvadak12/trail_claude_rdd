import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import PageShell from "@/components/roadwatch/PageShell";
import AnnotatedImage, { DamageTable } from "@/components/roadwatch/AnnotatedImage";
import ConditionCard from "@/components/roadwatch/ConditionCard";
import DetectionResult from "@/components/roadwatch/DetectionResult";
import SaveReportPanel from "@/components/roadwatch/SaveReportPanel";
import DownloadReportButton from "@/components/roadwatch/DownloadReportButton";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/ui/use-toast";
import { saveAnalysisReport } from "@/services/api";
import { reportModelFromAnalysis, shortReportId } from "@/lib/reportExport";
import { clearAnalysisSession, getAnalysisSession } from "@/lib/analysisSession";

const IDLE_SAVE = { status: "idle", error: null, report: null };

/** Result of one analysis: output image beside the score meter and damage table; the detailed analysis below. */
export default function AnalysisResult() {
  const session = getAnalysisSession();
  if (!session) return <Navigate to="/upload" replace />;
  return <ResultView session={session} />;
}

function ResultView({ session }) {
  const { file, result, reportId, analyzedAt, placeName, confirmedLoc, locationDetails } = session;
  const { isAuthenticated, isLoadingAuth } = useAuth();
  const { toast } = useToast();

  const [save, setSave] = useState(IDLE_SAVE);
  const [isPublic, setIsPublic] = useState(false);
  const [activeType, setActiveType] = useState(null); // shared by the image and the table
  const savingRef = useRef(false);
  const saving = save.status === "saving";
  const saved = save.status === "saved";

  // The upload page's preview link is released when it closes, so this page makes its own.
  const imageUrl = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(imageUrl), [imageUrl]);
  useEffect(() => window.scrollTo(0, 0), []);

  const handleSave = useCallback(async () => {
    if (savingRef.current || saved) return;
    savingRef.current = true;
    setSave({ status: "saving", error: null, report: null });
    try {
      const { report } = await saveAnalysisReport({
        reportId, file, analysis: result, location: confirmedLoc, placeName, details: locationDetails, isPublic,
      });
      setSave({ status: "saved", error: null, report });
      toast({ title: "Report saved", description: `${shortReportId(reportId)} is now in Road History.` });
    } catch (saveError) {
      setSave({
        status: "failed",
        error: saveError?.message || "The report could not be saved.",
        report: null,
        // The same photo was already saved by this user: link to that report instead of saving a duplicate.
        existingReportId: saveError?.code === "duplicate_report" ? saveError?.data?.existing_report_id || null : null,
      });
    } finally {
      savingRef.current = false;
    }
  }, [saved, reportId, file, result, confirmedLoc, placeName, locationDetails, isPublic, toast]);

  const analyzeAnother = () => {
    if (saving) return;
    if (isAuthenticated && !saved && !window.confirm("This report hasn't been saved to Road History yet. Leave anyway?")) return;
    clearAnalysisSession();
    // A full page load gives a clean upload page every time (the photo is not kept anyway),
    // so no state from this result can leave the next page blank.
    window.location.assign("/upload");
  };

  const lifecycle = {
    saving: { label: "Saving report", tone: "info" },
    saved: { label: "Report saved", tone: "ok" },
    failed: { label: "Save failed", tone: "error" },
  }[save.status] || { label: "Not saved yet", tone: "warn" };

  const getDownloadModel = () =>
    reportModelFromAnalysis({ reportId, analyzedAt, analysis: result, location: confirmedLoc, placeName, imageName: file?.name, saved });

  return (
    <PageShell className="lg:!pt-32">
      {/* minimal header: the score, photo and location below say the rest */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-medium tracking-[-.02em] sm:text-3xl">Analysis result</h1>
        <div className="flex flex-wrap items-center gap-3">
          <DownloadReportButton outline getModel={getDownloadModel} getImage={() => file} />
          <button
            type="button"
            onClick={analyzeAnother}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-transparent bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition hover:scale-[1.02]"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Analyze another photo
          </button>
        </div>
      </header>

      {/* output image | score meter + location */}
      <div className="mt-8 grid items-stretch gap-6 lg:grid-cols-[minmax(0,.92fr)_minmax(0,1.08fr)]">
        <div className="rw-card rounded-[28px] p-5 sm:p-6">
          <AnnotatedImage
            src={imageUrl}
            width={result.imageWidth}
            height={result.imageHeight}
            detections={result.detections}
            segments={result.segments}
            showTable={false}
            activeType={activeType}
            onActiveType={setActiveType}
          />
        </div>
        {/* right column fills the image card's height, so both columns end on the same line */}
        <div className="flex flex-col gap-6">
          {result.qualityScore != null ? <ConditionCard result={result} /> : null}
          <section aria-labelledby="damage-heading" className="flex-1 rw-card rounded-[28px] p-6 sm:p-7">
            <h2 id="damage-heading" className="card-title">Damage found</h2>
            <p className="mt-1 text-sm text-muted-foreground">Point at a row to highlight it on the photo.</p>
            <div className="mt-4">
              <DamageTable detections={result.detections} activeType={activeType} onActiveType={setActiveType} />
            </div>
          </section>
        </div>
      </div>


      <DetectionResult
        result={result}
        previewUrl={imageUrl}
        fileName={file?.name}
        address={placeName || null}
        reportId={reportId}
        displayId={shortReportId(reportId)}
        analyzedAt={analyzedAt}
        lifecycle={lifecycle}
        location={confirmedLoc}
        compact
      >
        <SaveReportPanel
          isAuthenticated={isAuthenticated}
          authLoading={isLoadingAuth}
          save={save}
          onSave={handleSave}
          isPublic={isPublic}
          onPublicChange={setIsPublic}
          locationPending={false}
          hasConfirmedLocation={Boolean(confirmedLoc)}
          displayId={shortReportId(reportId)}
          reportId={reportId}
        />
      </DetectionResult>
    </PageShell>
  );
}
