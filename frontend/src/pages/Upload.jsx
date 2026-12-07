import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Loader2, RefreshCw, ScanLine, UploadCloud } from "lucide-react";
import PageShell from "@/components/roadwatch/PageShell";
import PageIntro from "@/components/roadwatch/PageIntro";
import RoadScanAnimation from "@/components/roadwatch/RoadScanAnimation";
import AnnotatedImage from "@/components/roadwatch/AnnotatedImage";
import ConditionMeter from "@/components/roadwatch/ConditionMeter";
import DetectionResult from "@/components/roadwatch/DetectionResult";
import LocationPanel from "@/components/roadwatch/LocationPanel";
import SaveReportPanel from "@/components/roadwatch/SaveReportPanel";
import DownloadReportButton from "@/components/roadwatch/DownloadReportButton";
import { useAuth } from "@/lib/AuthContext";
import { useToast } from "@/components/ui/use-toast";
import { analyzeRoadImage, saveAnalysisReport } from "@/services/api";
import { reportModelFromAnalysis, shortReportId } from "@/lib/reportExport";
import { geocodeAddress, lookupArea, readExifGps, validateCoords } from "@/lib/geo";
import { readStampedLocation } from "@/lib/ocrLocation";

const MAX_BYTES = 12 * 1024 * 1024;
// The scan stays on screen at least this long, so the inspection is visible even when the model is fast.
const MIN_SCAN_MS = 3000;


const IDLE_SAVE = { status: "idle", error: null, report: null };
const SEV = [
  ["high", "High", "#ef4444"],
  ["medium", "Medium", "#f97316"],
  ["low", "Low", "#eab308"],
];

/** Quality score meter shown beside the output image once the analysis is done. */
export function ConditionCard({ result }) {
  const counts = result?.severitySummary || {};
  const total = result?.detections?.length ?? 0;
  return (
    <section aria-labelledby="condition-heading" className="rounded-[28px] border border-white/60 bg-card/80 p-6 shadow-sm backdrop-blur-md sm:p-7">
      <h2 id="condition-heading" className="text-lg font-semibold tracking-tight">Road condition</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {total ? `${total} ${total === 1 ? "defect" : "defects"} found in this photo` : "No damage found in this photo"}
      </p>
      <div className="mt-4">
        <ConditionMeter score={result.qualityScore} category={result.qualityCategory} />
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2 text-center">
        {SEV.map(([key, label, color]) => (
          <div key={key} className="rounded-[14px] bg-muted/70 px-3 py-2.5">
            <p className="text-xl font-semibold" style={{ color }}>{counts[key] ?? 0}</p>
            <p className="text-xs text-muted-foreground">{label} severity</p>
          </div>
        ))}
      </div>
    </section>
  );
}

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
  const [status, setStatus] = useState("idle"); // idle | analyzing | done | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [reportId, setReportId] = useState(null);
  const [analyzedAt, setAnalyzedAt] = useState(null);
  const [save, setSave] = useState(IDLE_SAVE);
  const [isPublic, setIsPublic] = useState(false);

  // Location: the photo's GPS data, else the coordinates printed on the photo (OCR), else a typed address.
  const [locStatus, setLocStatus] = useState("idle"); // idle | reading | ocr-reading | photo | ocr | manual
  const [locScan, setLocScan] = useState(false); // scan shown on the photo while its location is read
  const [address, setAddress] = useState("");
  const [addressSearch, setAddressSearch] = useState("idle"); // idle | searching | found | notfound | failed
  const [coords, setCoords] = useState({ lat: "", lng: "", accuracy: null });
  const [area, setArea] = useState("");
  const [city, setCity] = useState("");
  const [lookingUp, setLookingUp] = useState(false);

  const abortRef = useRef(null);
  const analyzingRef = useRef(false);
  const savingRef = useRef(false);
  const fileRef = useRef(null);

  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview]
  );
  useEffect(() => () => abortRef.current?.abort(), []);

  const busy = status === "analyzing";
  const scanning = busy || locScan;
  const saving = save.status === "saving";
  const saved = save.status === "saved";

  const checked = validateCoords(coords.lat, coords.lng);
  const source = { photo: "exif_gps", ocr: "photo_ocr" }[locStatus] || "manual_location";
  const confirmedLoc = checked.ok ? { lat: checked.lat, lng: checked.lng, source, accuracy: coords.accuracy } : null;
  // A typed address is kept in full; otherwise "Area, City".
  const placeName =
    locStatus === "manual" && address.trim() ? address.trim() : [area.trim(), city.trim()].filter(Boolean).join(", ");

  const clearReport = () => {
    setResult(null);
    setReportId(null);
    setAnalyzedAt(null);
    setSave(IDLE_SAVE);
    setStatus("idle");
    setError(null);
  };

  const clearLocation = () => {
    setCoords({ lat: "", lng: "", accuracy: null });
    setArea("");
    setCity("");
    setLookingUp(false);
    setAddress("");
    setAddressSearch("idle");
  };

  // `printed` = area/city read from the photo's stamp; it wins over the map lookup when present.
  const fillFrom = async (next, lat, lng, accuracy, kind, printed = null) => {
    if (fileRef.current !== next) return;
    setCoords({ lat: lat.toFixed(6), lng: lng.toFixed(6), accuracy });
    setLocStatus(kind);
    setArea(printed?.area || "");
    setCity(printed?.city || "");
    if (printed?.area && printed?.city) return;
    setLookingUp(true);
    try {
      const found = await lookupArea(lat, lng);
      if (fileRef.current !== next || !found) return;
      setArea((current) => current || found.area || "");
      setCity((current) => current || found.city || "");
    } catch {
      /* lookup unavailable: the boxes stay editable */
    } finally {
      if (fileRef.current === next) setLookingUp(false);
    }
  };

  // Decide the location for a new photo, while the scan runs over it (at least MIN_SCAN_MS):
  //   1. GPS data saved in the photo (EXIF)                 -> fills the boxes straight away
  //   2. coordinates printed on the photo, read with OCR    -> e.g. GPS Map Camera stamps
  //   3. neither                                            -> ask for the address
  const locate = async (next) => {
    clearLocation();
    setLocScan(true);
    setLocStatus("reading");
    const started = Date.now();
    try {
      const fromExif = await readExifGps(next);
      if (fileRef.current !== next) return;
      if (fromExif) {
        fillFrom(next, fromExif.lat, fromExif.lng, null, "photo");
        return;
      }
      setLocStatus("ocr-reading");
      let stamp = null;
      try {
        stamp = await readStampedLocation(next);
      } catch {
        stamp = null; // OCR unavailable (e.g. offline): ask for the address instead
      }
      if (fileRef.current !== next) return;
      if (stamp?.lat != null) {
        fillFrom(next, stamp.lat, stamp.lng, null, "ocr", stamp);
        return;
      }
      setLocStatus("manual");
      if (stamp) {
        setArea(stamp.area || "");
        setCity(stamp.city || "");
      }
    } finally {
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, MIN_SCAN_MS - (Date.now() - started))));
      if (fileRef.current === next) setLocScan(false);
    }
  };

  // Turn the typed address into coordinates (and area/city when they are still empty).
  const findAddress = async () => {
    if (!address.trim() || addressSearch === "searching") return;
    setAddressSearch("searching");
    try {
      const found = await geocodeAddress(address);
      if (!found) {
        setAddressSearch("notfound");
        return;
      }
      setCoords({ lat: found.lat.toFixed(6), lng: found.lng.toFixed(6), accuracy: null });
      setArea((current) => current || found.area || "");
      setCity((current) => current || found.city || "");
      setAddressSearch("found");
    } catch {
      setAddressSearch("failed");
    }
  };

  const chooseFile = (next) => {
    if (!next || scanning || saving) return;
    if (!next.type.startsWith("image/")) {
      setError("Choose an image file (JPG, PNG or WEBP).");
      return;
    }
    if (next.size > MAX_BYTES) {
      setError("That image is larger than 12 MB. Choose a smaller one.");
      return;
    }
    clearReport();
    fileRef.current = next;
    setFile(next);
    setPreview((current) => {
      if (current) URL.revokeObjectURL(current);
      return URL.createObjectURL(next);
    });
    locate(next);
  };

  const analyze = useCallback(async () => {
    if (!file || analyzingRef.current || locScan) return; // blocks double clicks and Enter-key repeats
    analyzingRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus("analyzing");
    setError(null);
    setResult(null);
    setSave(IDLE_SAVE);
    setReportId(null);
    // The scan stays on screen for at least MIN_SCAN_MS, however quickly the model answers.
    const started = Date.now();
    const settle = () => new Promise((resolve) => setTimeout(resolve, Math.max(0, MIN_SCAN_MS - (Date.now() - started))));
    try {
      let analysis;
      try {
        analysis = await analyzeRoadImage(file, { location: placeName, signal: controller.signal });
      } catch (analysisError) {
        if (analysisError?.name !== "AbortError") await settle();
        throw analysisError;
      }
      await settle();
      if (controller.signal.aborted) return;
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
  }, [file, placeName, locScan]);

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
      toast({ title: "Report saved", description: `${shortReportId(reportId)} is now in Road History.` });
    } catch (saveError) {
      setSave({ status: "failed", error: saveError?.message || "The report could not be saved.", report: null });
    } finally {
      savingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved, result, file, reportId, coords, locStatus, placeName, isPublic]);

  const reset = () => {
    if (busy || saving) return;
    if (result && isAuthenticated && !saved) {
      const proceed = window.confirm("This report hasn't been saved to Road History yet. Start over anyway?");
      if (!proceed) return;
    }
    if (preview) URL.revokeObjectURL(preview);
    fileRef.current = null;
    setFile(null);
    setPreview(null);
    clearReport();
    clearLocation();
    setLocStatus("idle");
    setLocScan(false);
    setIsPublic(false);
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
      placeName,
      imageName: file?.name,
      saved,
    });

  return (
    <PageShell>
      <div className="relative isolate">
        <RoadBackdrop />

        <PageIntro
          label="Road inspection"
          title="Inspect a road from one photo."
          description="Upload a photo of the road surface to detect damage and score its condition."
        />

        <div className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {/* Photo */}
          <div className="rounded-[28px] border border-white/60 bg-card/80 p-5 text-card-foreground shadow-sm backdrop-blur-md sm:p-6">
            <input
              id="road-image-input"
              type="file"
              accept="image/*"
              className="peer sr-only"
              disabled={scanning || saving}
              onChange={(event) => {
                chooseFile(event.target.files && event.target.files[0]);
                event.target.value = ""; // allow choosing the same file again
              }}
            />

            {preview && status === "done" && result ? (
              <AnnotatedImage
                src={preview}
                width={result.imageWidth}
                height={result.imageHeight}
                detections={result.detections}
                segments={result.segments}
              />
            ) : preview ? (
              <div className="relative aspect-square overflow-hidden rounded-[22px] bg-[#1d2622]">
                <img
                  src={preview}
                  alt="Selected road"
                  className={`h-full w-full object-cover transition-[filter,transform] duration-500 ${scanning ? "scale-[1.03] blur-[4px]" : ""}`}
                />
                {scanning ? <RoadScanAnimation key={busy ? "analyze" : "locate"} mode={busy ? "analyze" : "locate"} /> : null}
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
                className={`flex aspect-square cursor-pointer flex-col items-center justify-center gap-4 rounded-[22px] border border-dashed px-6 text-center transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary ${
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
                <span className="text-lg font-medium">Drop a road photo here</span>
                <span className="text-sm text-muted-foreground">or click to browse · JPG, PNG or WEBP, up to 12 MB</span>
              </label>
            )}

            <p role="status" className="sr-only">
              {busy ? "Analyzing road image" : locScan ? "Reading the photo's location" : ""}
            </p>

          </div>

          {/* Quality score, location and actions */}
          <div className="space-y-6">
            {status === "done" && result?.qualityScore != null ? <ConditionCard result={result} /> : null}
            <LocationPanel
              status={locStatus}
              lat={coords.lat}
              lng={coords.lng}
              area={area}
              city={city}
              lookingUp={lookingUp}
              onLatLng={(lat, lng) => setCoords({ lat, lng, accuracy: null })}
              address={address}
              onAddress={(value) => {
                setAddress(value);
                if (addressSearch !== "searching") setAddressSearch("idle");
              }}
              onFindAddress={findAddress}
              addressSearch={addressSearch}
              onArea={setArea}
              onCity={setCity}
              disabled={busy || saving || saved}
            />
            <div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={analyze}
                disabled={!file || scanning || saving || status === "done"}
                aria-busy={busy}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition hover:scale-[1.02] disabled:opacity-50"
              >
                {busy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Analyzing…
                  </>
                ) : (
                  <>
                    <ScanLine className="h-4 w-4" aria-hidden="true" />
                    Analyze road
                  </>
                )}
              </button>
              {file ? (
                <button
                  type="button"
                  onClick={reset}
                  disabled={scanning || saving}
                  className="inline-flex items-center justify-center rounded-full border border-primary/40 px-6 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/5 disabled:opacity-50"
                >
                  Start over
                </button>
              ) : null}
            </div>

            {error ? (
              <div role="alert" className="mt-5 rounded-[16px] bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {status === "error" ? <p className="mb-1 font-semibold">The analysis didn't complete</p> : null}
                <p>{error}</p>
                {file && status === "error" ? (
                  <button type="button" onClick={analyze} className="mt-3 inline-flex items-center gap-2 font-semibold underline">
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Try again
                  </button>
                ) : null}
              </div>
            ) : null}
            </div>
          </div>
        </div>

        {status === "done" && result ? (
          <DetectionResult
            result={result}
            previewUrl={preview}
            fileName={file?.name}
            onReset={reset}
            address={placeName || null}
            reportId={reportId}
            displayId={shortReportId(reportId)}
            analyzedAt={analyzedAt}
            lifecycle={lifecycle}
            location={confirmedLoc}
            compact
            actions={<DownloadReportButton showJson getModel={getDownloadModel} getImage={() => file} />}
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
        ) : null}
      </div>
    </PageShell>
  );
}
