import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import PageShell from "@/components/roadwatch/PageShell";
import AnnotatedImage, { DamageTable } from "@/components/roadwatch/AnnotatedImage";
import ConditionCard from "@/components/roadwatch/ConditionCard";
import DetectionResult from "@/components/roadwatch/DetectionResult";
import LocationPanel from "@/components/roadwatch/LocationPanel";
import SaveReportPanel from "@/components/roadwatch/SaveReportPanel";
import DownloadReportButton from "@/components/roadwatch/DownloadReportButton";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/ui/use-toast";
import { saveAnalysisReport } from "@/services/api";
import { reportModelFromAnalysis, shortReportId } from "@/lib/reportExport";
import { clearAnalysisSession, getAnalysisSession } from "@/lib/analysisSession";

const IDLE_SAVE = { status: "idle", error: null, report: null };

/** Result of one analysis: output image, score meter and location on top; the analysis tables below. */
export default function AnalysisResult() {
  const session = getAnalysisSession();
  if (!session) return <Navigate to="/upload" replace />;
  return <ResultView session={session} />;
}

function ResultView({ session }) {
  const { file, result, reportId, analyzedAt, coords, locStatus, area, city, address, placeName, confirmedLoc } = session;
  const navigate = useNavigate();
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
      const { report } = await saveAnalysisReport({ reportId, file, analysis: result, location: confirmedLoc, placeName, isPublic });
      setSave({ status: "saved", error: null, report });
      toast({ title: "Report saved", description: `${shortReportId(reportId)} is now in Road History.` });
    } catch (saveError) {
      setSave({ status: "failed", error: saveError?.message || "The report could not be saved.", report: null });
    } finally {
      savingRef.current = false;
    }
  }, [saved, reportId, file, result, confirmedLoc, placeName, isPublic, toast]);

  const analyzeAnother = () => {
    if (saving) return;
    if (isAuthenticated && !saved && !window.confirm("This report hasn't been saved to Road History yet. Leave anyway?")) return;
    clearAnalysisSession();
    navigate("/upload");
  };

  const lifecycle = {
    saving: { label: "Saving report", tone: "info" },
    saved: { label: "Report saved", tone: "ok" },
    failed: { label: "Save failed", tone: "error" },
  }[save.status] || { label: "Not saved yet", tone: "warn" };

  const getDownloadModel = () =>
    reportModelFromAnalysis({ reportId, analyzedAt, analysis: result, location: confirmedLoc, placeName, imageName: file?.name, saved });

  return (
    <PageShell>
      {/* minimal header: the score, photo and location below say the rest */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-medium tracking-[-.02em] sm:text-3xl">Analysis result</h1>
        <div className="flex flex-wrap items-center gap-3">
          <DownloadReportButton showJson getModel={getDownloadModel} getImage={() => file} />
          <button
            type="button"
            onClick={analyzeAnother}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:scale-[1.02]"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Analyze another photo
          </button>
        </div>
      </header>

      {/* output image | score meter + location */}
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,.85fr)]">
        <div className="rounded-[28px] border border-white/60 bg-card/80 p-5 shadow-sm backdrop-blur-md sm:p-6">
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
        <div className="space-y-6">
          {result.qualityScore != null ? <ConditionCard result={result} /> : null}
          <LocationPanel locked status={locStatus} lat={coords.lat} lng={coords.lng} area={area} city={city} address={address} />
        </div>
      </div>

      {/* analysis tables */}
      <section aria-labelledby="damage-heading" className="mt-6 rounded-[28px] border border-white/60 bg-card/80 p-6 shadow-sm backdrop-blur-md sm:p-8">
        <h2 id="damage-heading" className="text-lg font-semibold tracking-tight">Damage found</h2>
        <p className="mt-1 text-sm text-muted-foreground">Point at a row to highlight that damage on the photo.</p>
        <div className="mt-4">
          <DamageTable detections={result.detections} activeType={activeType} onActiveType={setActiveType} />
        </div>
      </section>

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
