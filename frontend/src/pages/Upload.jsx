import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Loader2, RefreshCw, UploadCloud } from "lucide-react";
import PageShell from "@/components/roadwatch/PageShell";
import PageIntro from "@/components/roadwatch/PageIntro";
import RoadScanAnimation from "@/components/roadwatch/RoadScanAnimation";
import DetectionResult from "@/components/roadwatch/DetectionResult";
import LocationPanel from "@/components/roadwatch/LocationPanel";
import SaveReportPanel from "@/components/roadwatch/SaveReportPanel";
import DownloadReportButton from "@/components/roadwatch/DownloadReportButton";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/ui/use-toast";
import { analyzeRoadImage, saveAnalysisReport } from "@/services/api";
import { DAMAGE_TYPES } from "@/lib/roadwatch";
import { reportModelFromAnalysis, shortReportId } from "@/lib/reportExport";

const MAX_BYTES = 12 * 1024 * 1024;
const NO_LOCATION = { state: "none" };
const IDLE_SAVE = { status: "idle", error: null, report: null };

/** crypto.randomUUID() only exists on secure origins; fall back so plain-http dev still works. */
function newReportId() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  const bytes = c.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
  return [hex.slice(0, 4), hex.slice(4, 6), hex.slice(6, 8), hex.slice(8, 10), hex.slice(10)]
    .map((part) => part.join(""))
    .join("-");
}

/* Decorative road backdrop. Pure CSS/SVG; the dash animation is stopped by the global reduced-motion rule. */
function RoadBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 -top-40 -z-10 h-[760px] overflow-hidden">
      <svg
        viewBox="0 0 1200 760"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-0 h-full w-full opacity-[0.16]"
      >
        <polygon points="60,760 1140,760 650,150 550,150" fill="hsl(var(--primary))" />
        <line x1="600" y1="760" x2="600" y2="150" stroke="hsl(var(--primary-foreground))" strokeWidth="7" className="road-dashes-svg" />
        <line x1="190" y1="760" x2="560" y2="150" stroke="hsl(var(--primary-foreground))" strokeWidth="3" opacity="0.7" />
        <line x1="1010" y1="760" x2="640" y2="150" stroke="hsl(var(--primary-foreground))" strokeWidth="3" opacity="0.7" />
      </svg>
      <div className="absolute inset-0 bg-gradient-to-b from-accent/80 via-background/70 to-background" />
    </div>
  );
}

export default function Upload() {
  const { isAuthenticated, isLoadingAuth } = useAuth();
  const { toast } = useToast();
  const reduceMotion = useReducedMotion();

  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [placeName, setPlaceName] = useState("");
  const [loc, setLoc] = useState(NO_LOCATION);
  const [panelKey, setPanelKey] = useState(0); // remounts LocationPanel on reset
  const [status, setStatus] = useState("idle"); // idle | analyzing | done | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [reportId, setReportId] = useState(null);
  const [analyzedAt, setAnalyzedAt] = useState(null);
  const [save, setSave] = useState(IDLE_SAVE);
  const [isPublic, setIsPublic] = useState(false);

  const abortRef = useRef(null);
  const analyzingRef = useRef(false);
  const savingRef = useRef(false);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview]
  );
  useEffect(() => () => abortRef.current?.abort(), []);

  const busy = status === "analyzing";
  const saving = save.status === "saving";
  const saved = save.status === "saved";
  const confirmedLoc = loc.state === "confirmed" ? { lat: loc.lat, lng: loc.lng, source: loc.source, accuracy: loc.accuracy } : null;

  const clearReport = () => {
    setResult(null);
    setReportId(null);
    setAnalyzedAt(null);
    setSave(IDLE_SAVE);
    setStatus("idle");
    setError(null);
  };

  const chooseFile = (next) => {
    if (!next || busy || saving) return;
    if (!next.type.startsWith("image/")) {
      setError("Choose an image file (JPG, PNG, WEBP or similar).");
      return;
    }
    if (next.size > MAX_BYTES) {
      setError("That image is larger than 12 MB. Choose a smaller one.");
      return;
    }
    clearReport();
    // A location read from the previous photo's metadata does not belong to the new one.
    if (loc.source === "exif_gps") {
      setLoc(NO_LOCATION);
      setPanelKey((key) => key + 1);
    }
    setFile(next);
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return URL.createObjectURL(next);
    });
  };

  const analyze = useCallback(async () => {
    if (!file || analyzingRef.current) return; // blocks double clicks and Enter-key repeats
    analyzingRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus("analyzing");
    setError(null);
    setResult(null);
    setSave(IDLE_SAVE);
    setReportId(null);
    try {
      // Only the image (and the optional place-name text) goes to the analysis service.
      const analysis = await analyzeRoadImage(file, { location: placeName.trim(), signal: controller.signal });
      setResult(analysis);
      setReportId(newReportId());
      setAnalyzedAt(new Date());
      setStatus("done");
    } catch (analysisError) {
      if (analysisError?.name === "AbortError") return;
      setError(analysisError?.message || "The image could not be analyzed.");
      setStatus("error");
    } finally {
      analyzingRef.current = false;
      abortRef.current = null;
    }
  }, [file, placeName]);

  const handleSave = useCallback(async () => {
    if (savingRef.current || saved || !result || !file || !reportId) return;
    savingRef.current = true;
    setSave({ status: "saving", error: null, report: null });
    try {
      const { report } = await saveAnalysisReport({
        reportId,
        file,
        analysis: result,
        location: confirmedLoc,
        placeName,
        isPublic,
      });
      setSave({ status: "saved", error: null, report });
      toast({
        title: "Report saved",
        description: `${shortReportId(reportId)} is now in Road History.`,
      });
    } catch (saveError) {
      setSave({ status: "failed", error: saveError?.message || "The report could not be saved.", report: null });
    } finally {
      savingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved, result, file, reportId, loc, placeName, isPublic]);

  const reset = () => {
    if (busy || saving) return;
    if (result && isAuthenticated && !saved) {
      const proceed = window.confirm("This report hasn't been saved to Road History yet. Start over anyway?");
      if (!proceed) return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setFile(null);
    setPreview(null);
    clearReport();
    setPlaceName("");
    setLoc(NO_LOCATION);
    setIsPublic(false);
    setPanelKey((key) => key + 1);
  };

  const lifecycle = useMemo(() => {
    if (status === "analyzing") return { label: "Analysis in progress", tone: "info" };
    if (status === "error") return { label: "Analysis failed", tone: "error" };
    if (status === "done") {
      if (save.status === "saving") return { label: "Saving report", tone: "info" };
      if (save.status === "saved") return { label: "Report saved", tone: "ok" };
      if (save.status === "failed") return { label: "Save failed", tone: "error" };
      return { label: "Analysis completed · not saved yet", tone: "warn" };
    }
    return null;
  }, [status, save.status]);

  const getDownloadModel = () =>
    reportModelFromAnalysis({
      reportId,
      analyzedAt,
      analysis: result,
      location: confirmedLoc,
      placeName: placeName.trim(),
      imageName: file?.name,
      saved,
    });

  const locationPanel = (
    <LocationPanel
      key={panelKey}
      loc={loc}
      onChange={setLoc}
      file={file}
      placeName={placeName}
      onPlaceNameChange={setPlaceName}
      disabled={busy || saving || saved}
    />
  );

  return (
    <PageShell>
      <div className="relative isolate">
        <RoadBackdrop />

        <PageIntro
          label="Road analysis"
          title="Take a closer look at any road."
          description="Upload a road image and RoadWatch sends it to the connected analysis service, then shows you exactly what came back. Save the report to Road History or download it."
        />

        <div className="mt-12 grid gap-6 lg:grid-cols-[1.15fr_.85fr]">
          <div className="space-y-6">
            <div className="rounded-[28px] border border-white/60 bg-card/80 p-6 text-card-foreground shadow-sm backdrop-blur-md sm:p-8">
              <input
                id="road-image-input"
                type="file"
                accept="image/*"
                className="peer sr-only"
                disabled={busy || saving}
                onChange={(event) => {
                  chooseFile(event.target.files && event.target.files[0]);
                  event.target.value = ""; // allow choosing the same file again
                }}
              />

              {preview ? (
                <div className="relative overflow-hidden rounded-[24px] bg-muted">
                  <img src={preview} alt="Selected road" className="max-h-[460px] w-full object-contain" />
                  {busy ? <RoadScanAnimation /> : null}
                </div>
              ) : (
                <label
                  htmlFor="road-image-input"
                  onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragging(false);
                    chooseFile(event.dataTransfer.files && event.dataTransfer.files[0]);
                  }}
                  className={`flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-4 rounded-[24px] border border-dashed px-6 text-center transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary ${
                    dragging ? "border-primary bg-primary/10" : "border-primary/40 hover:border-primary"
                  }`}
                >
                  <motion.span
                    animate={reduceMotion ? undefined : { y: [0, -8, 0] }}
                    transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
                    className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10"
                  >
                    <UploadCloud className="h-8 w-8 text-primary" aria-hidden="true" />
                  </motion.span>
                  <span className="text-lg font-medium">Choose a road image</span>
                  <span className="max-w-xs text-sm text-muted-foreground">
                    Drop an image here or browse your files. JPG, PNG or WEBP up to 12 MB.
                  </span>
                </label>
              )}

              <p role="status" className="sr-only">
                {busy ? "Analyzing road image" : ""}
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={analyze}
                  disabled={!file || busy || saving || status === "done"}
                  aria-busy={busy}
                  className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition hover:scale-[1.02] disabled:opacity-50"
                >
                  {busy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Analyzing…
                    </>
                  ) : (
                    "Analyze Road"
                  )}
                </button>
                {file ? (
                  <button
                    type="button"
                    onClick={reset}
                    disabled={busy || saving}
                    className="inline-flex items-center justify-center rounded-full border border-primary/40 px-6 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/5 disabled:opacity-50"
                  >
                    Clear
                  </button>
                ) : (
                  <label
                    htmlFor="road-image-input"
                    className="inline-flex cursor-pointer items-center justify-center rounded-full border border-primary/40 px-6 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/5"
                  >
                    Browse
                  </label>
                )}
              </div>

              {error ? (
                <div role="alert" className="mt-5 rounded-[16px] bg-destructive/10 px-4 py-3 text-sm text-destructive">
                  {status === "error" ? <p className="mb-1 text-xs font-semibold uppercase tracking-wide">Analysis failed</p> : null}
                  <p>{error}</p>
                  {file && status === "error" ? (
                    <button
                      type="button"
                      onClick={analyze}
                      className="mt-3 inline-flex items-center gap-2 font-semibold underline"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry analysis
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Before analysis the location controls sit here; afterwards they move into the report. */}
            {status !== "done" ? locationPanel : null}
          </div>

          <aside className="space-y-6">
            <div className="rounded-[24px] border border-white/60 bg-card/80 p-6 text-card-foreground shadow-sm backdrop-blur-md">
              <p className="text-sm font-semibold">What RoadWatch looks for</p>
              <ul className="mt-4 space-y-3">
                {DAMAGE_TYPES.map((type) => (
                  <li key={type.value} className="flex items-center gap-3 text-sm">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                    {type.label}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-[24px] bg-muted/80 p-6 backdrop-blur-md">
              <p className="text-sm font-semibold">How the scan works</p>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                The scanning animation runs only while the request is in flight. The moment the service answers, the
                animation stops and the real detections appear. If the service fails, the animation stops and the error
                is shown instead.
              </p>
            </div>
            <div className="rounded-[24px] bg-muted/80 p-6 backdrop-blur-md">
              <p className="text-sm font-semibold">Your location stays yours</p>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Location is optional. It is only read after you click, only saved after you confirm it and save the
                report, and only shown publicly if you choose to share the report.
              </p>
            </div>
          </aside>
        </div>

        {status === "done" && result ? (
          <DetectionResult
            result={result}
            previewUrl={preview}
            fileName={file?.name}
            onReset={reset}
            address={placeName.trim() || null}
            reportId={reportId}
            displayId={shortReportId(reportId)}
            analyzedAt={analyzedAt}
            lifecycle={lifecycle}
            location={confirmedLoc}
            actions={
              <DownloadReportButton
                showJson
                getModel={getDownloadModel}
                getImage={() => file}
              />
            }
          >
            {locationPanel}
            <SaveReportPanel
              isAuthenticated={isAuthenticated}
              authLoading={isLoadingAuth}
              save={save}
              onSave={handleSave}
              isPublic={isPublic}
              onPublicChange={setIsPublic}
              locationPending={loc.state === "pending"}
              hasConfirmedLocation={Boolean(confirmedLoc)}
              displayId={shortReportId(reportId)}
              reportId={reportId}
            />
          </DetectionResult>
        ) : null}
      </div>
    </PageShell>
  );
}
