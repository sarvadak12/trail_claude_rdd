import { useRef, useState } from "react";
import { FileJson, FileText, Loader2 } from "lucide-react";
import { downloadReportJson, downloadReportPdf } from "@/lib/reportExport";

/**
 * `getModel` is called at click time so the file always contains the current data.
 * `getImage` returns a File/Blob (live report) or an image URL (saved report), or null.
 */
export default function DownloadReportButton({
  getModel,
  getImage = () => null,
  showJson = false,
  compact = false,
  label = "Download Report",
  className = "",
  outline = false, // secondary style, for pages where another button is the main action
}) {
  const [busy, setBusy] = useState(null); // null | "pdf" | "json"
  const [error, setError] = useState(null);
  const lock = useRef(false);

  const run = async (kind) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(kind);
    setError(null);
    try {
      const model = getModel();
      if (!model) throw new Error("There is no report data to download yet.");
      if (kind === "pdf") await downloadReportPdf(model, getImage());
      else downloadReportJson(model);
    } catch (downloadError) {
      setError(downloadError?.message || "The report could not be created.");
    } finally {
      lock.current = false;
      setBusy(null);
    }
  };

  const sizing = compact ? "px-4 py-2 text-xs" : "px-6 py-3 text-sm";

  return (
    <div className={`flex flex-wrap items-center gap-3 ${className}`}>
      <button
        type="button"
        onClick={() => run("pdf")}
        disabled={busy !== null}
        className={`inline-flex items-center justify-center gap-2 rounded-full border font-semibold transition disabled:opacity-60 ${
          outline
            ? "border-primary/40 text-primary hover:bg-primary/5"
            : "border-transparent bg-primary text-primary-foreground hover:scale-[1.02]"
        } ${sizing}`}
      >
        {busy === "pdf" ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <FileText className="h-4 w-4" aria-hidden="true" />
        )}
        {busy === "pdf" ? "Preparing PDF…" : label}
      </button>
      {showJson ? (
        <button
          type="button"
          onClick={() => run("json")}
          disabled={busy !== null}
          className={`inline-flex items-center justify-center gap-2 rounded-full border border-primary/40 font-semibold text-primary transition-colors hover:bg-primary/5 disabled:opacity-60 ${sizing}`}
        >
          <FileJson className="h-4 w-4" aria-hidden="true" />
          JSON
        </button>
      ) : null}
      {error ? (
        <p role="alert" className="basis-full text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
